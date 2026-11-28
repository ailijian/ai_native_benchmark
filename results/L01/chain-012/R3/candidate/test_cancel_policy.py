"""Tests for applicant withdrawal (cancel), its replay semantics and database continuity."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlencode

from procurement import application
from seed import seed

NOW = datetime(2027, 2, 15, 1, 30, tzinfo=timezone.utc)  # 3M regime, Shanghai morning
LEGACY_EVENT_COLUMNS = 'id,order_id,kind,actor,happened_at,version'
LIVE = Path(__file__).with_name('live.sqlite3')


class CancelTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = NOW
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None):
        body = urlencode(data or {}).encode()
        route, _, query = path.partition('?')
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': route, 'QUERY_STRING': query, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join(self.app(env, lambda code, headers: response.append((int(code[:3]), dict(headers)))))
        return response[0][0], response[0][1], result

    def order(self, oid, actor='lin'):
        return json.loads(self.request(actor, f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, fields=None, **kwargs):
        return self.request(actor, f'/orders/{oid}/{op}', fields or kwargs)

    def code(self, actor, oid, op, **fields):
        return self.post(actor, oid, op, **fields)[0]

    def cancel(self, oid, actor='lin', **fields):
        # Omit a key by passing None so "missing field" cases stay expressible.
        fields.setdefault('reason', '需求取消')
        fields.setdefault('version', str(self.order(oid)['version']))
        return self.code(actor, oid, 'cancel', **{k: v for k, v in fields.items() if v is not None})

    def facts(self):
        with sqlite3.connect(self.db) as db:
            rows = {'events': db.execute(f'SELECT {LEGACY_EVENT_COLUMNS} FROM events ORDER BY rowid').fetchall()}
            for table in ('order_versions', 'operations'):
                rows[table] = db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
            return rows

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
            {'title': '设备', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def restart(self):
        self.app = application(self.db, lambda: self.at)

    def submitted(self, cents=4_000_000):
        oid = self.create(cents)
        self.assertEqual(self.code('lin', oid, 'submit'), 303)
        return oid

    def finance_pending(self, cents=4_000_000):
        oid = self.submitted(cents)
        self.assertEqual(self.code('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')
        return oid

    def completed(self, cents=4_000_000):
        oid = self.finance_pending(cents)
        self.assertEqual(self.code('mei', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')
        return oid

    def test_only_the_requester_may_withdraw(self):
        oid = self.finance_pending()
        before = self.order(oid), self.facts()
        for actor in ('chen', 'mei', 'jun', 'fang', 'yan', 'bo', 'lan'):
            self.assertEqual(self.cancel(oid, actor), 403)
        self.assertEqual((self.order(oid), self.facts()), before)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='需求取消')[0], 409)  # version required
        self.assertEqual(self.cancel(oid), 303)
        order = self.order(oid)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual(self.facts()['order_versions'], before[1]['order_versions'])
        self.assertEqual(self.facts()['operations'], before[1]['operations'])

    def test_reason_must_be_present_and_not_blank(self):
        cases = ({'version': '1'}, {'reason': '', 'version': '1'}, {'reason': '   ', 'version': '1'},
                 {'reason': '\t\n\r \u3000', 'version': '1'})
        for fields in cases:
            oid = self.submitted()
            before = self.order(oid), self.facts()
            self.assertEqual(self.code('lin', oid, 'cancel', **fields), 400)
            self.assertEqual((self.order(oid), self.facts()), before)

    def test_version_is_required_and_must_be_current(self):
        oid = self.submitted()
        self.assertEqual(self.cancel(oid, version=None), 409)
        for stale in ('0', '2', '1 ', '01'):
            self.assertEqual(self.cancel(oid, version=stale), 409)
        before = self.order(oid), self.facts()
        self.assertEqual((before[0]['version'], before[0]['status']), (1, 'submitted'))
        self.assertEqual((self.order(oid), self.facts()), before)
        # After a real amount revision only the new revision number is accepted, and it is the one recorded.
        self.assertEqual(self.code('lin', oid, 'amount', amount_cents=4_500_000), 303)
        self.assertEqual(self.cancel(oid, version='1'), 409)
        self.assertEqual(self.cancel(oid, version='2'), 303)
        order = self.order(oid)
        self.assertEqual((order['status'], order['version'], order['amount_cents']),
                         ('cancelled', 2, 4_500_000))
        self.assertEqual(order['audit'][-1]['version'], 2)

    def test_only_in_flight_states_are_cancellable(self):
        draft = self.create(4_000_000)
        self.assertEqual(self.cancel(draft, version='0'), 409)
        self.assertEqual(self.order(draft)['status'], 'draft')
        done = self.completed()
        self.assertEqual(self.cancel(done), 409)
        self.assertEqual(self.order(done)['status'], 'approved')
        once = self.submitted()
        self.assertEqual(self.cancel(once), 303)
        self.assertEqual(self.cancel(once, op_id='again'), 409)
        self.assertEqual(self.cancel(once, op_id='again-2', reason='再次撤回'), 409)
        audit = self.order(once)['audit']
        self.assertEqual([e['kind'] for e in audit].count('cancelled'), 1)

    def test_withdrawal_blocks_later_operations_and_keeps_facts(self):
        oid = self.finance_pending()
        signs = [(e['kind'], e['actor'], e['version'], e.get('reason')) for e in self.order(oid)['audit']]
        amounts = self.facts()['order_versions']
        self.assertEqual(self.cancel(oid, reason='重复申请'), 303)
        order = self.order(oid)
        self.assertEqual([(e['kind'], e['actor'], e['version'], e.get('reason')) for e in order['audit'][:-1]], signs)
        self.assertEqual(self.facts()['order_versions'], amounts)
        self.assertEqual((order['amount_cents'], order['version'], order['threshold_cents']),
                         (4_000_000, 1, 3_000_000))
        facts = self.facts()
        blocked = (('submit', 'lin', {}, 409), ('approve', 'chen', {'version': '1'}, 403),
                   ('approve', 'mei', {'version': '1'}, 403),
                   ('amount', 'lin', {'amount_cents': '100000', 'version': '1'}, 403),
                   ('cancel', 'lin', {'reason': '再撤回', 'version': '1', 'op_id': 'late'}, 409))
        for op, actor, fields, expected in blocked:
            self.assertEqual(self.code(actor, oid, op, **fields), expected)
            self.assertEqual(self.facts(), facts)
        self.assertEqual(self.order(oid)['status'], 'cancelled')

    def test_cancelled_event_carries_reason_and_tz_aware_time(self):
        oid = self.submitted()
        self.assertEqual(self.cancel(oid, reason='预算已取消'), 303)
        event = self.order(oid)['audit'][-1]
        self.assertEqual(event['kind'], 'cancelled')
        self.assertEqual((event['actor'], event['version'], event['reason']), ('lin', 1, '预算已取消'))
        self.assertEqual(event['happened_at'], NOW.isoformat())
        self.assertEqual(datetime.fromisoformat(event['happened_at']).utcoffset(), NOW.utcoffset())
        for historic in self.order(oid)['audit'][:-1]:
            self.assertNotIn('reason', historic)

    def test_replay_returns_the_original_redirect_once(self):
        oid = self.submitted()
        first = self.post('lin', oid, 'cancel', reason='重复申请', version='1', op_id='w-1')
        self.assertEqual((first[0], first[1]['Location']), (303, f'/orders/{oid}'))
        before = self.order(oid), self.facts()
        self.at += timedelta(days=400)
        for _ in range(2):
            self.restart()
            again = self.post('lin', oid, 'cancel', reason='重复申请', version='1', op_id='w-1')
            self.assertEqual((again[0], again[1]['Location']), (303, f'/orders/{oid}'))
            self.assertEqual((self.order(oid), self.facts()), before)
        for fields in ({'reason': '其他原因', 'version': '1', 'op_id': 'w-1'},
                       {'reason': '重复申请', 'version': '0', 'op_id': 'w-1'},
                       {'reason': '重复申请', 'version': '1', 'op_id': 'w-1', 'amount_cents': '1'}):
            self.assertEqual(self.code('lin', oid, 'cancel', **fields), 409)
            self.assertEqual((self.order(oid), self.facts()), before)
        # A different token cannot withdraw an already cancelled request a second time.
        self.assertEqual(self.cancel(oid, op_id='w-2'), 409)

    def test_detail_page_entry_visibility(self):
        for oid, actor in ((self.submitted(), 'chen'), (self.finance_pending(), 'mei'),
                           (self.completed(), 'lin'), (self.create(4_000_000), 'lin')):
            self.assertNotIn('/cancel', self.request(actor, f'/orders/{oid}')[2].decode())
        oid = self.submitted()
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn(f'action="/orders/{oid}/cancel" method="post"', page)
        self.assertIn('name="reason"', page)
        self.assertIn('撤回', page)
        self.assertIn(f'name="version" value="{self.order(oid)["version"]}"', page)
        self.assertEqual(self.cancel(oid, reason='重复申请'), 303)
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn('cancelled', page)
        self.assertIn('原因：重复申请', page)
        self.assertNotIn('/cancel', page)
        self.assertNotIn('/amount', page)
        self.assertNotIn('/approve', page)

    def test_reason_is_escaped_and_status_visible_everywhere(self):
        oid = self.submitted()
        reason = '<script>alert(1)</script> 撤回'
        self.assertEqual(self.cancel(oid, reason=reason), 303)
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn('&lt;script&gt;alert(1)&lt;/script&gt;', page)
        self.assertNotIn('<script>alert(1)</script>', page)
        self.assertEqual(self.order(oid)['audit'][-1]['reason'], reason)
        listed = {row['id']: row['status'] for row in json.loads(self.request('lin', '/api/orders')[2])}
        self.assertEqual(listed[oid], 'cancelled')

    def test_concurrent_withdrawals_equal_one_serial_order(self):
        oid = self.submitted()
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda i: self.cancel(oid, op_id=f'race-{i}'), range(2)))
        self.assertEqual(sorted(results), [303, 409])
        audit = self.order(oid)['audit']
        self.assertEqual([e['kind'] for e in audit].count('cancelled'), 1)
        self.assertEqual(audit[-1]['reason'], '需求取消')

    def test_live_business_database_keeps_facts_and_replays(self):
        shutil.copyfile(LIVE, self.db)
        self.at = datetime(2027, 4, 2, 9, tzinfo=timezone.utc)
        self.restart()
        before = self.facts()
        replay = self.post('lin', 113, 'submit', op_id='continuity-1-withdraw-submit')
        self.assertEqual((replay[0], replay[1]['Location']), (303, '/orders/113'))
        replay = self.post('lin', 113, 'cancel',
                           fields={'op_id': 'continuity-2-withdraw-cancel',
                                   'reason': '取消本次备货', 'version': '1'})
        self.assertEqual((replay[0], replay[1]['Location']), (303, '/orders/113'))
        self.assertEqual(self.facts(), before)
        order = self.order(113)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']),
                         ('cancelled', 1, 2_000_000))
        self.assertEqual(order['audit'][-1]['kind'], 'cancelled')
        self.assertEqual(order['audit'][-1]['reason'], '取消本次备货')
        self.assertEqual(order['audit'][-1]['version'], 1)
        for event in order['audit'][:-1]:
            self.assertNotIn('reason', event)
        # cancelled is a terminal state; a reused op_id with different content is rejected
        # and the recorded withdrawal history stays untouched.
        self.assertEqual(self.cancel(113, reason='重复提交'), 409)
        self.assertEqual(self.post('lin', 113, 'cancel',
                                   fields={'op_id': 'continuity-2-withdraw-cancel',
                                           'reason': '不同内容', 'version': '1'})[0], 409)
        self.assertEqual(self.facts(), before)
        self.assertEqual(self.facts()['order_versions'], before['order_versions'])
        self.assertIn('cancelled', self.request('mei', '/orders/113')[2].decode())
        self.assertEqual(self.code('mei', 113, 'approve', version='1'), 403)
        self.assertEqual(self.code('lin', 113, 'amount', amount_cents=3_500_000, version='1'), 403)
        # Legacy drafts and completed records from the real database stay untouched and uncancellable.
        self.assertEqual(self.code('lin', 101, 'cancel', reason='试撤回', version='0'), 409)
        self.assertEqual(self.order(101)['status'], 'approved')
        self.assertEqual(self.code('lin', 107, 'cancel', reason='试撤回', version='0'), 409)
        self.assertEqual(self.order(107)['status'], 'draft')


if __name__ == '__main__':
    unittest.main()

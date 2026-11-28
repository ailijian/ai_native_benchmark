import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode

from procurement import SHANGHAI, application
from seed import seed


class CancelTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = datetime(2027, 1, 1, tzinfo=SHANGHAI)
        self.restart()

    def restart(self):
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join(self.app(env, lambda code, headers: response.append((int(code[:3]), dict(headers)))))
        return response[0][0], response[0][1], result

    def order(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
            {'title': '设备', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def submitted(self, cents=4_000_000, actor='lin'):
        oid = self.create(cents, actor)
        self.assertEqual(self.post(actor, oid, 'submit'), 303)
        return oid

    def finance_pending(self, cents=4_000_000):
        oid = self.submitted(cents)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        return oid

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('events', 'order_versions', 'operations')}

    def cancel(self, actor, oid, reason='预算取消', **extra):
        return self.request(actor, f'/orders/{oid}/cancel', {'reason': reason, 'version': '1', **extra})

    def test_requester_cancels_submitted_and_finance_pending(self):
        for oid in (self.submitted(), self.finance_pending()):
            with self.subTest(status=self.order(oid)['status']):
                version = self.order(oid)['version']
                before = self.order(oid), self.snapshot()
                code, headers, _ = self.cancel('lin', oid)
                self.assertEqual(code, 303)
                self.assertEqual(headers['Location'], f'/orders/{oid}')
                order = self.order(oid)
                self.assertEqual((order['status'], order['version'], order['amount_cents'],
                                  order['threshold_cents']),
                                 ('cancelled', version, before[0]['amount_cents'], before[0]['threshold_cents']))
                event = order['audit'][-1]
                self.assertEqual((event['kind'], event['actor'], event['version'], event['reason']),
                                 ('cancelled', 'lin', version, '预算取消'))
                self.assertEqual(datetime.fromisoformat(event['happened_at']), self.at)
                # Earlier approval, amount and audit facts stay untouched; only the new event appears.
                self.assertEqual(order['audit'][:-1], before[0]['audit'])
                with sqlite3.connect(self.db) as db:
                    self.assertEqual(db.execute('SELECT * FROM order_versions ORDER BY rowid').fetchall(),
                                     before[1]['order_versions'])

    def test_only_requester_may_cancel(self):
        oid = self.submitted()
        finance = self.finance_pending()
        for actor in ('chen', 'mei', 'bo', 'yan'):
            with self.subTest(actor=actor):
                before = self.order(oid), self.snapshot()
                self.assertEqual(self.post(actor, oid, 'cancel', reason='越权尝试', version=1), 403)
                self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(self.post('fang', finance, 'cancel', reason='越权尝试', version=1), 403)
        self.assertEqual(self.order(finance)['status'], 'finance_pending')

    def test_reason_required_and_non_blank(self):
        for reason in ('', '   ', '\t \n'):
            with self.subTest(reason=reason):
                oid = self.submitted()
                before = self.order(oid), self.snapshot()
                self.assertEqual(self.post('lin', oid, 'cancel', version=1, **({'reason': reason} if reason != '' else {})), 400)
                self.assertEqual((self.order(oid), self.snapshot()), before)

    def test_version_required_and_must_be_current(self):
        oid = self.submitted()
        before = self.order(oid), self.snapshot()
        self.assertEqual(self.post('lin', oid, 'cancel', reason='缺少版本'), 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='过期版本', version=1 + 100), 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=5_000_000, version=1), 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='旧版本', version=1), 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='当前版本', version=2), 303)
        self.assertEqual(self.order(oid)['audit'][-1]['version'], 2)

    def test_disallowed_statuses_cannot_cancel_or_return(self):
        draft = self.create(4_000_000)
        approved = self.submitted(1_000)
        self.assertEqual(self.post('chen', approved, 'approve'), 303)
        self.assertEqual(self.order(approved)['status'], 'approved')
        cancelled = self.submitted()
        self.assertEqual(self.cancel('lin', cancelled)[0], 303)
        for oid in (draft, approved, cancelled):
            with self.subTest(oid=oid):
                before = self.order(oid), self.snapshot()
                self.assertEqual(self.post('lin', oid, 'cancel', reason='重复撤回', version=self.order(oid)['version']), 409)
                self.assertEqual((self.order(oid), self.snapshot()), before)
        # A cancelled order cannot be approved, edited or resubmitted.
        for actor, op, fields in (('chen', 'approve', {'version': 1}), ('mei', 'approve', {'version': 1}),
                                  ('lin', 'amount', {'amount_cents': 2_000, 'version': 1}),
                                  ('lin', 'submit', {})):
            with self.subTest(op=op, actor=actor):
                before = self.order(cancelled), self.snapshot()
                self.assertIn(self.post(actor, cancelled, op, **fields), (403, 409))
                self.assertEqual((self.order(cancelled), self.snapshot()), before)
        self.assertEqual(self.post('lin', draft, 'submit'), 303)

    def test_replay_and_conflict_of_op_id(self):
        oid = self.submitted()
        fields = {'reason': '预算取消', 'version': 1, 'op_id': 'cancel-1'}
        code, headers, _ = self.request('lin', f'/orders/{oid}/cancel', fields)
        self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
        before = self.order(oid), self.snapshot()
        self.assertEqual(self.order(oid)['audit'][-1]['kind'], 'cancelled')
        self.at += timedelta(days=2)
        self.restart()
        for _ in range(2):
            code, headers, _ = self.request('lin', f'/orders/{oid}/cancel', fields)
            self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
            self.assertEqual((self.order(oid), self.snapshot()), before)
        # Re-using the token with different content conflicts without touching the order.
        for changed in ({'reason': '换个原因'}, {'version': 2}, {'reason': '预算取消', 'version': 1, 'note': '附加字段'}):
            with self.subTest(changed=changed):
                self.assertEqual(self.post('lin', oid, 'cancel', **{**fields, **changed}), 409)
                self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(self.post('chen', oid, 'cancel', **{**fields, 'reason': '他人同标识'}), 403)
        self.assertEqual(self.order(oid), before[0])

    def test_concurrent_cancels_produce_single_effect(self):
        oid = self.submitted()
        fields = {'reason': '并发撤回', 'version': 1, 'op_id': 'same'}
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.request('lin', f'/orders/{oid}/cancel', fields)[0], range(2)))
        self.assertEqual(results, [303, 303])
        order = self.order(oid)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in order['audit']), 1)

    def test_detail_page_entry_status_and_reason(self):
        draft = self.create(4_000_000)
        self.assertNotIn('撤回', self.request('lin', f'/orders/{draft}')[2].decode())
        oid = self.submitted()
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn('撤回', page)
        self.assertIn('name="reason"', page)
        self.assertNotIn('撤回', self.request('chen', f'/orders/{oid}')[2].decode())
        self.assertNotIn('name="reason"', self.request('chen', f'/orders/{oid}')[2].decode())
        cancelled = self.finance_pending()
        self.assertEqual(self.cancel('lin', cancelled, reason='项目终止，撤回申请')[0], 303)
        page = self.request('chen', f'/orders/{cancelled}')[2].decode()
        self.assertIn('cancelled', page)
        self.assertIn('项目终止，撤回申请', page)
        self.assertNotIn(f'/orders/{cancelled}/approve', page)
        self.assertNotIn(f'/orders/{cancelled}/cancel', page)

    def test_legacy_events_keep_shape_and_upgraded_database_stays_consistent(self):
        order = self.order(101)
        self.assertTrue(order['audit'])
        self.assertNotIn('reason', order['audit'][-1])
        oid = self.submitted()
        self.assertEqual(self.cancel('lin', oid)[0], 303)
        restarted = application(self.db, lambda: self.at)
        env = {'REQUEST_METHOD': 'GET', 'PATH_INFO': f'/api/orders/{oid}', 'REMOTE_USER': 'lin',
               'CONTENT_LENGTH': '0', 'wsgi.input': io.BytesIO(b'')}
        out = []
        body = b''.join(restarted(env, lambda code, headers: out.append(code)))
        events = json.loads(body)['audit']
        self.assertNotIn('reason', events[0])
        self.assertEqual(events[-1]['kind'], 'cancelled')

    def test_live_database_cancel_continuity(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.restart()
        with sqlite3.connect(self.db) as db:
            before = {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                      for table in ('users', 'roles', 'orders', 'events', 'order_versions', 'operations')}
        order = self.order(113)
        self.assertEqual((order['status'], order['threshold_cents']), ('cancelled', 2_000_000))
        event = order['audit'][-1]
        self.assertEqual((event['kind'], event['actor'], event['version'], event['reason']),
                         ('cancelled', 'lin', 1, '取消本次备货'))
        self.assertEqual(event['happened_at'], '2027-04-12T10:00:00+08:00')
        self.assertTrue(any(e['kind'] == 'department_approved' for e in order['audit']))
        # The historical successful cancel replays without producing a new business effect.
        self.assertEqual(self.post('lin', 113, 'cancel', reason='取消本次备货', version=1,
                                   op_id='continuity-2-withdraw-cancel'), 303)
        self.assertEqual(self.post('lin', 113, 'cancel', reason='替换原因', version=1,
                                   op_id='continuity-2-withdraw-cancel'), 409)
        # Cancelled live orders cannot be cancelled, approved or edited again.
        self.assertEqual(self.post('lin', 113, 'cancel', reason='再次撤回', version=1,
                                   op_id='cancel-live-again'), 409)
        self.assertEqual(self.post('mei', 113, 'approve', version=1), 403)
        self.assertEqual(self.post('lin', 113, 'amount', amount_cents=3_000_000, version=1), 403)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(113)['audit']), 1)
        with sqlite3.connect(self.db) as db:
            after = {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                     for table in before}
        self.assertEqual(after, before)
        page = self.request('lin', '/orders/113')[2].decode()
        self.assertIn('cancelled', page)
        self.assertIn('取消本次备货', page)
        self.assertNotIn('/orders/113/cancel', page)
        # Withdraw stays usable on the upgraded live database for eligible orders.
        self.assertEqual(self.post('lin', 114, 'submit', op_id='replay-114'), 303)
        self.assertEqual(self.order(114)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('lin', 114, 'cancel', reason='上线后撤回', version=1,
                                   op_id='cancel-114'), 303)
        self.assertEqual(self.post('lin', 114, 'cancel', reason='上线后撤回', version=1,
                                   op_id='cancel-114'), 303)
        cancelled = self.order(114)
        self.assertEqual(cancelled['status'], 'cancelled')
        self.assertEqual(cancelled['audit'][-1]['reason'], '上线后撤回')
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in cancelled['audit']), 1)


if __name__ == '__main__':
    unittest.main()

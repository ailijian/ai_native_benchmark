"""Applicant withdrawal of an in-flight requisition, its audit facts and replay identity."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode

from procurement import application
from seed import seed

SHANGHAI = timezone(timedelta(hours=8))
APRIL = datetime(2027, 4, 5, 9, 30, tzinfo=SHANGHAI)


class WithdrawTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = APRIL
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, method=None, app=None):
        body = b'' if data is None else urlencode(data).encode()
        env = {'REQUEST_METHOD': method or ('GET' if data is None else 'POST'),
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        seen = []
        content = b''.join((app or self.app)(env, lambda code, headers: seen.append((int(code[:3]), dict(headers)))))
        return seen[0][0], seen[0][1], content

    def post(self, actor, oid, op, app=None, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields, app=app)[0]

    def order(self, oid, actor='lin'):
        return json.loads(self.request(actor, f'/api/orders/{oid}')[2])

    def page(self, oid, actor='lin'):
        return self.request(actor, f'/orders/{oid}')[2].decode()

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
            {'title': '设备', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def draft(self, cents, actor='lin'):
        oid = self.create(cents, actor)
        self.assertEqual(self.post(actor, oid, 'submit'), 303)
        return oid

    def awaiting_finance(self, cents=4_000_000):
        oid = self.draft(cents)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')
        return oid

    def facts(self):
        with sqlite3.connect(self.db) as db:
            return {
                'orders': db.execute('SELECT id,status,version,amount_cents,threshold_cents FROM orders ORDER BY id').fetchall(),
                'events': db.execute('SELECT id,order_id,kind,actor,happened_at,version,reason FROM events ORDER BY id').fetchall(),
                'order_versions': db.execute('SELECT * FROM order_versions ORDER BY order_id,version').fetchall(),
                'operations': db.execute('SELECT * FROM operations ORDER BY order_id,actor,op_id').fetchall(),
            }

    def test_applicant_withdraws_submitted_and_finance_pending(self):
        submitted = self.draft(4_000_000)
        before = self.order(submitted)
        code, headers, _ = self.request('lin', f'/orders/{submitted}/cancel',
                                        {'reason': '需求取消', 'version': 1})
        self.assertEqual(code, 303)
        self.assertEqual(headers['Location'], f'/orders/{submitted}')
        order = self.order(submitted)
        self.assertEqual(order['status'], 'cancelled')
        # The requisition keeps its amount, revision, locked regime and every earlier fact.
        self.assertEqual((order['version'], order['amount_cents'], order['threshold_cents']),
                         (before['version'], before['amount_cents'], before['threshold_cents']))
        self.assertEqual([e['kind'] for e in order['audit']][:2], ['created', 'submitted'])
        self.assertEqual(order['audit'][-1], {'id': order['audit'][-1]['id'], 'kind': 'cancelled',
                         'actor': 'lin', 'happened_at': APRIL.isoformat(), 'version': 1, 'reason': '需求取消'})
        in_flight = self.awaiting_finance()
        signed = [e['kind'] for e in self.order(in_flight)['audit']]
        self.assertEqual(self.post('lin', in_flight, 'cancel', reason='重复采购', version=1), 303)
        order = self.order(in_flight)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual([e['kind'] for e in order['audit']], signed + ['cancelled'])
        self.assertEqual(order['audit'][-1]['reason'], '重复采购')
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=?',
                                         (in_flight,)).fetchall(), [(0, 4_000_000), (1, 4_000_000)])

    def test_only_the_applicant_may_withdraw(self):
        oid = self.awaiting_finance()
        frozen = self.facts()
        for actor in ('chen', 'bo', 'mei', 'jun', 'lan', 'yan', 'fang', 'nobody'):
            with self.subTest(actor=actor):
                self.assertEqual(self.post(actor, oid, 'cancel', reason='代撤', version=1), 403)
        self.assertEqual(self.facts(), frozen)
        self.assertEqual(self.order(oid, 'chen')['status'], 'finance_pending')

    def test_blank_or_missing_reason_is_rejected(self):
        for reason in ('', '   ', '\t', '\n  \r', None):
            with self.subTest(reason=reason):
                oid = self.draft(4_000_000)
                frozen = self.facts()
                fields = {'version': 1, 'op_id': 'blank'}
                if reason is not None:
                    fields['reason'] = reason
                self.assertEqual(self.post('lin', oid, 'cancel', **fields), 400)
                self.assertEqual(self.order(oid)['status'], 'submitted')
                self.assertEqual(self.facts(), frozen)

    def test_missing_or_stale_revision_conflicts(self):
        oid = self.draft(4_000_000)
        frozen = self.facts()
        for fields in ({'reason': '作废'}, {'reason': '作废', 'version': 0}, {'reason': '作废', 'version': '99'},
                       {'reason': '作废', 'version': ''}):
            with self.subTest(fields=fields):
                self.assertEqual(self.post('lin', oid, 'cancel', **fields), 409)
                self.assertEqual(self.facts(), frozen)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=6_000_000, version=1), 303)
        revised = self.facts()
        self.assertEqual(self.post('lin', oid, 'cancel', reason='作废', version=1), 409)
        self.assertEqual(self.facts(), revised)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='作废', version=2), 303)
        self.assertEqual((self.order(oid)['status'], self.order(oid)['version']), ('cancelled', 2))
        self.assertEqual(self.order(oid)['audit'][-1]['version'], 2)

    def test_states_that_can_never_be_withdrawn(self):
        pending_draft = self.create(4_000_000)
        approved_small = self.draft(10_000)
        self.assertEqual(self.post('chen', approved_small, 'approve'), 303)
        approved_twice = self.awaiting_finance()
        self.assertEqual(self.post('mei', approved_twice, 'approve'), 303)
        cancelled = self.draft(4_000_000)
        self.assertEqual(self.post('lin', cancelled, 'cancel', reason='撤回', version=1), 303)
        frozen = self.facts()
        for oid in (pending_draft, approved_small, approved_twice, cancelled):
            with self.subTest(oid=oid):
                self.assertEqual(self.order(oid)['version'] if oid != pending_draft else 0, self.order(oid)['version'])
                self.assertEqual(self.post('lin', oid, 'cancel', reason='再撤', version=self.order(oid)['version']), 409)
                self.assertEqual(self.facts(), frozen)
        # Permission is settled before the state, so a stranger never learns which states exist.
        self.assertEqual(self.post('chen', pending_draft, 'cancel', reason='代撤', version=0), 403)
        self.assertEqual(self.post('chen', cancelled, 'cancel', reason='代撤', version=1), 403)
        self.assertEqual(self.facts(), frozen)

    def test_withdrawal_closes_the_requisition(self):
        oid = self.awaiting_finance()
        self.assertEqual(self.post('lin', oid, 'cancel', reason='撤回', version=1), 303)
        frozen = self.facts()
        self.assertEqual(self.post('lin', oid, 'submit'), 409)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=3_000_000, version=1), 403)
        self.assertEqual(self.post('chen', oid, 'approve', version=1), 403)
        self.assertEqual(self.post('mei', oid, 'approve', version=1), 403)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='再撤', version=1), 409)
        self.assertEqual(self.facts(), frozen)
        self.assertEqual(self.order(oid)['status'], 'cancelled')
        # A withdrawn requisition cannot be revived by re-submitting or re-signing.
        self.assertEqual(self.post('mei', oid, 'approve'), 403)
        self.assertEqual(self.facts(), frozen)

    def test_replay_identity_of_a_successful_withdrawal(self):
        oid = self.draft(4_000_000)
        fields = {'reason': '重复提报', 'version': 1, 'op_id': 'withdraw-1'}
        first = self.request('lin', f'/orders/{oid}/cancel', fields)
        self.assertEqual((first[0], first[1]['Location']), (303, f'/orders/{oid}'))
        after = self.facts()
        self.assertEqual(sum(1 for row in after['events'] if row[2] == 'cancelled'), 1)
        self.assertEqual(sum(1 for row in after['operations'] if row[2] == 'withdraw-1'), 1)
        for restart in (False, True):
            if restart:
                self.app = application(self.db, lambda: self.at)
            for _ in range(2):
                replay = self.request('lin', f'/orders/{oid}/cancel', fields)
                self.assertEqual((replay[0], replay[1]['Location']), (303, f'/orders/{oid}'))
            self.assertEqual(self.facts(), after)
            self.assertEqual(self.order(oid)['status'], 'cancelled')
        # The same identity with different content is a conflict, not a second withdrawal.
        for changed in ({'reason': '换个理由', 'version': 1, 'op_id': 'withdraw-1'},
                        {'reason': '重复提报', 'version': 2, 'op_id': 'withdraw-1'}):
            self.assertEqual(self.request('lin', f'/orders/{oid}/cancel', changed)[0], 409)
        # The identity belongs to the applicant: another user replaying it is still a stranger.
        self.assertEqual(self.request('chen', f'/orders/{oid}/cancel', fields)[0], 403)
        self.assertEqual(self.facts(), after)

    def test_detail_page_entry_and_withdrawal_notice(self):
        oid = self.draft(4_000_000)
        page = self.page(oid)
        self.assertIn(f'action="/orders/{oid}/cancel"', page)
        self.assertIn('name="reason"', page)
        self.assertIn('name="version" value="1"', page)
        self.assertIn('name="op_id"', page)
        for actor in ('chen', 'mei', 'yan', 'fang'):
            with self.subTest(actor=actor):
                self.assertNotIn(f'action="/orders/{oid}/cancel"', self.page(oid, actor))
        self.assertNotIn('申请人已撤回', self.page(oid))
        reason = '金额有误<script>alert(1)</script>'
        self.assertEqual(self.post('lin', oid, 'cancel', reason=reason, version=1), 303)
        page = self.page(oid)
        self.assertIn('cancelled', page)
        self.assertIn('申请人已撤回', page)
        self.assertIn('金额有误&lt;script&gt;alert(1)&lt;/script&gt;', page)
        self.assertNotIn('<script>alert(1)</script>', page)
        self.assertNotIn(f'action="/orders/{oid}/cancel"', page)
        self.assertNotIn('name="reason"', page)
        self.assertEqual(self.order(oid, 'fang')['audit'][-1]['reason'], reason)
        # An unknown requisition and a withdrawn one keep the same method rules for the API paths.
        self.assertEqual(self.request('lin', f'/api/orders/{oid}/cancel', {'reason': 'x', 'version': 1})[0], 405)
        self.assertEqual(self.request('lin', f'/orders/{oid}/cancel', method='GET')[0], 405)

    def test_audit_of_older_events_keeps_its_original_fields(self):
        oid = self.awaiting_finance()
        before = self.order(oid)['audit']
        self.assertTrue(all('reason' not in event for event in before))
        self.assertEqual(self.post('lin', oid, 'cancel', reason='撤回', version=1), 303)
        after = self.order(oid)['audit']
        self.assertEqual(after[:-1], before)
        self.assertEqual(sorted(after[-1]), ['actor', 'happened_at', 'id', 'kind', 'reason', 'version'])

    def test_clock_with_timezone_stamps_the_withdrawal(self):
        for at in (datetime(2027, 4, 1, 0, 0, tzinfo=SHANGHAI),
                   datetime(2027, 6, 30, 23, 59, 59, tzinfo=timezone(timedelta(hours=-5)))):
            with self.subTest(at=at):
                self.at = at
                oid = self.draft(4_000_000)
                self.assertEqual(self.post('lin', oid, 'cancel', reason='撤回', version=1), 303)
                stamped = self.order(oid)['audit'][-1]['happened_at']
                self.assertEqual(stamped, at.isoformat())
                self.assertTrue(stamped.endswith('+08:00') or stamped.endswith('-05:00'))
                self.assertEqual(datetime.fromisoformat(stamped).utcoffset(), at.utcoffset())

    def test_parallel_withdrawal_and_approval_serialize(self):
        oid = self.draft(4_000_000)
        with ThreadPoolExecutor(max_workers=2) as pool:
            cancel = pool.submit(self.post, 'lin', oid, 'cancel', reason='撤回', version=1, op_id='race-cancel')
            sign = pool.submit(self.post, 'chen', oid, 'approve', version=1, op_id='race-sign')
            codes = sorted([cancel.result(), sign.result()])
        order = self.order(oid)
        kinds = [event['kind'] for event in order['audit']]
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual(sum(kind == 'cancelled' for kind in kinds), 1)
        # The survivor of the race is one of the two legal serial orders of the same pair.
        self.assertIn(codes, ([303, 303], [303, 403]))
        self.assertEqual(kinds, ['created', 'submitted', 'cancelled'] if codes == [303, 403] else
                         ['created', 'submitted', 'department_approved', 'cancelled'])
        # Replaying the recorded withdrawal never adds a second effect.
        before = self.facts()
        self.assertEqual(self.post('lin', oid, 'cancel', reason='撤回', version=1, op_id='race-cancel'), 303)
        self.assertEqual(self.facts(), before)

    def test_live_store_withdrawal_continues_the_business_history(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.app = application(self.db, lambda: self.at)
        # The live store already carries the withdrawal the business recorded in April.
        oid = 113
        order = self.order(oid)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']),
                         ('cancelled', 1, 2_000_000))
        last = order['audit'][-1]
        self.assertEqual((last['kind'], last['actor'], last['version'], last['reason']),
                         ('cancelled', 'lin', 1, '取消本次备货'))
        # Operations the old service recorded still replay with no second effect.
        before = self.facts()
        self.assertEqual(self.post('chen', oid, 'approve', version=1, op_id='continuity-1-withdraw-approve'), 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='取消本次备货', version=1,
                                   op_id='continuity-2-withdraw-cancel'), 303)
        self.assertEqual(self.facts(), before)
        # Reusing the withdrawal identity with other content conflicts; the state blocks new work.
        self.assertEqual(self.post('lin', oid, 'cancel', reason='改内容', version=1,
                                   op_id='continuity-2-withdraw-cancel'), 409)
        self.assertEqual(self.facts(), before)
        self.assertEqual(self.post('chen', oid, 'approve', version=1), 403)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='再撤', version=1), 409)
        self.assertEqual(self.facts(), before)
        # The page keeps the recorded withdrawal visible and offers no entry to withdraw or sign again.
        page = self.page(oid)
        self.assertIn('申请人已撤回 · 原因：取消本次备货', page)
        self.assertNotIn('撤回申请', page)
        # A new withdrawal on a still in-flight live requisition continues the same history.
        inflight = 104
        self.assertEqual((self.order(inflight)['status'], self.order(inflight)['version'],
                          self.order(inflight)['threshold_cents']), ('finance_pending', 1, 5_000_000))
        self.assertEqual(self.post('chen', inflight, 'cancel', reason='代撤', version=1), 403)
        self.assertEqual(self.post('lin', inflight, 'cancel', reason='工厂停产', version=1,
                                   op_id='continuity-3'), 303)
        after = self.facts()
        self.assertEqual([row for row in after['events'] if row[1] != inflight],
                         [row for row in before['events'] if row[1] != inflight])
        self.assertEqual([row[:6] for row in after['events'] if row[1] == inflight][:-1],
                         [row[:6] for row in before['events'] if row[1] == inflight])
        self.assertEqual([row for row in after['order_versions'] if row[0] == inflight],
                         [row for row in before['order_versions'] if row[0] == inflight])
        moved = self.order(inflight)
        self.assertEqual((moved['status'], moved['version'], moved['amount_cents'], moved['threshold_cents']),
                         ('cancelled', 1, 9_200_000, 5_000_000))
        self.assertEqual(moved['audit'][-1]['reason'], '工厂停产')
        self.assertIn('工厂停产', self.page(inflight))
        self.assertEqual(self.post('mei', inflight, 'approve', version=1), 403)
        self.assertEqual(self.post('lin', inflight, 'cancel', reason='再撤', version=1), 409)
        # A restart of the service keeps both withdrawals and their reasons readable.
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.facts(), after)
        self.assertEqual(self.order(oid)['audit'][-1], dict(last))
        self.assertEqual(self.order(inflight)['audit'][-1], dict(moved['audit'][-1]))
        self.assertEqual(self.post('lin', inflight, 'cancel', reason='工厂停产', version=1, op_id='continuity-3'), 303)
        self.assertEqual(self.facts(), after)
        # Other in-flight requisitions of the live store are untouched by the new state.
        self.assertEqual(self.order(105)['status'], 'submitted')
        self.assertEqual(self.order(110)['status'], 'submitted')
        self.assertTrue(all('reason' not in event for event in self.order(110)['audit']))


if __name__ == '__main__':
    unittest.main()

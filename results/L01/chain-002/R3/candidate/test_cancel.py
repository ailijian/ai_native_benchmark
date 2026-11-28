import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

import test_policy
from procurement import application


class CancelTests(unittest.TestCase):
    setUp = test_policy.PolicyTests.setUp
    request = test_policy.PolicyTests.request
    order = test_policy.PolicyTests.order
    post = test_policy.PolicyTests.post
    create = test_policy.PolicyTests.create
    snapshot = test_policy.PolicyTests.snapshot

    def submitted(self, cents=4_000_000):
        oid = self.create(cents)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
        return oid

    def test_cancel_states_preserve_facts_and_display(self):
        for finance in (False, True):
            oid = self.submitted()
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=5_000_000, version=1), 303)
            if finance:
                self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
            before, facts = self.order(oid), self.snapshot()
            page = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn(f'action="/orders/{oid}/cancel"', page)
            self.assertIn('name="reason"', page)
            self.assertIn('name="version" value="2"', page)
            reason = '  采购取消 <script>alert(1)</script> & 调整\n'
            code, headers, _ = self.request('lin', f'/orders/{oid}/cancel',
                                           {'reason': reason, 'version': 2})
            self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
            after = self.order(oid)
            self.assertEqual({k: v for k, v in after.items() if k not in ('status', 'audit')},
                             {k: v for k, v in before.items() if k not in ('status', 'audit')})
            self.assertEqual(after['status'], 'cancelled')
            self.assertEqual(after['audit'][:-1], before['audit'])
            event = after['audit'][-1]
            self.assertEqual({k: event[k] for k in ('kind', 'actor', 'version', 'reason', 'happened_at')},
                             dict(kind='cancelled', actor='lin', version=2, reason=reason,
                                  happened_at=self.at.isoformat()))
            self.assertIsNotNone(datetime.fromisoformat(event['happened_at']).utcoffset())
            self.assertEqual(self.snapshot()['order_versions'], facts['order_versions'])
            self.assertEqual(self.snapshot()['operations'], facts['operations'])
            page = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn('cancelled', page)
            self.assertIn('&lt;script&gt;', page)
            self.assertNotIn('<script>', page)
            self.assertNotIn('<form', page)
            for actor, op, fields, expected in (
                ('lin', 'submit', {}, 409), ('lin', 'amount', {'amount_cents': 1}, 403),
                ('chen', 'approve', {'version': 2}, 403), ('mei', 'approve', {'version': 2}, 403),
                ('lin', 'cancel', {'reason': '再次撤回', 'version': 2}, 409)):
                self.assertEqual(self.post(actor, oid, op, **fields), expected)
            # Previously successful submission remains replayable without resurrecting the order.
            self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
            self.assertEqual(self.order(oid), after)

    def test_invalid_requests_are_atomic(self):
        oid = self.submitted()
        before = self.order(oid), self.snapshot()
        cases = [(actor, {'reason': '取消', 'version': 1}, 403)
                 for actor in ('chen', 'mei', 'jun', 'yan', 'unknown')]
        cases += [('lin', fields, code) for fields, code in (
            ({'version': 1}, 400), ({'reason': '', 'version': 1}, 400),
            ({'reason': ' \t\r\n\u3000', 'version': 1}, 400),
            ({'reason': '取消'}, 409), ({'reason': '取消', 'version': ''}, 409),
            ({'reason': '取消', 'version': 0}, 409))]
        for actor, fields, code in cases:
            self.assertEqual(self.post(actor, oid, 'cancel', op_id='retry', **fields), code)
            self.assertEqual((self.order(oid), self.snapshot()), before)
        for actor in ('chen', 'mei', 'jun', 'yan'):
            self.assertNotIn(f'/orders/{oid}/cancel', self.request(actor, f'/orders/{oid}')[2].decode())
        for state in ('draft', 'approved'):
            other = self.create(100)
            if state == 'approved':
                self.post('lin', other, 'submit')
                self.post('chen', other, 'approve', version=1)
            original = self.order(other)
            self.assertEqual(self.post('lin', other, 'cancel', reason='取消', version=original['version']), 409)
            self.assertEqual(self.order(other), original)
            self.assertNotIn(f'/orders/{other}/cancel', self.request('lin', f'/orders/{other}')[2].decode())
        self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=1, op_id='retry'), 303)

    def test_replay_concurrency_and_restart(self):
        oid = self.submitted()
        fields = dict(reason='采购计划改变', version=1, op_id='cancel')
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.request('lin', f'/orders/{oid}/cancel', fields), range(2)))
        self.assertEqual([(r[0], r[1]['Location']) for r in results], [(303, f'/orders/{oid}')] * 2)
        before = self.order(oid), self.snapshot()
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', oid, 'cancel', **fields), 303)
        for changes in ({'reason': '其他原因'}, {'reason': '  '}, {'version': 2}):
            self.assertEqual(self.post('lin', oid, 'cancel', **{**fields, **changes}), 409)
        self.assertEqual(self.post('chen', oid, 'cancel', **fields), 403)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_cancel_races_with_revision_and_approval(self):
        for op in ('amount', 'approve'):
            oid = self.submitted(100)
            with ThreadPoolExecutor(max_workers=2) as pool:
                cancel = pool.submit(self.post, 'lin', oid, 'cancel', reason='取消', version=1)
                other = (pool.submit(self.post, 'lin', oid, op, amount_cents=200, version=1)
                         if op == 'amount' else pool.submit(self.post, 'chen', oid, op, version=1))
                outcomes = cancel.result(), other.result()
            self.assertIn(outcomes, ((303, 403), (409, 303)))
            order = self.order(oid)
            if outcomes[0] == 303:
                self.assertEqual((order['status'], order['version']), ('cancelled', 1))
                self.assertEqual(order['audit'][-1]['kind'], 'cancelled')
            else:
                self.assertEqual(order['status'], 'submitted' if op == 'amount' else 'approved')
                self.assertFalse(any(e['kind'] == 'cancelled' for e in order['audit']))

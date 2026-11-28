import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor

import test_policy
from procurement import application


class CancelTests(unittest.TestCase):
    setUp = test_policy.PolicyTests.setUp
    request = test_policy.PolicyTests.request
    order = test_policy.PolicyTests.order
    post = test_policy.PolicyTests.post
    create = test_policy.PolicyTests.create

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('orders', 'events', 'order_versions', 'operations')}

    def submitted(self):
        oid = self.create(6_000_000)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
        return oid

    def test_success_preserves_facts_and_terminal_state(self):
        for finance in (False, True):
            with self.subTest(finance=finance):
                oid = self.submitted()
                self.assertEqual(self.post('lin', oid, 'amount', amount_cents=7_000_000, version=1), 303)
                if finance:
                    self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
                before = self.order(oid)
                versions = self.snapshot()['order_versions']
                reason = '  预算调整 <script>alert(1)</script>\n '
                fields = dict(reason=reason, version=2, op_id='cancel')
                code, headers, _ = self.request('lin', f'/orders/{oid}/cancel', fields)
                self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
                after = self.order(oid)
                self.assertEqual({k: v for k, v in after.items() if k not in ('status', 'audit')},
                                 {k: v for k, v in before.items() if k not in ('status', 'audit')})
                self.assertEqual(after['status'], 'cancelled')
                self.assertEqual(after['audit'][:-1], before['audit'])
                event = after['audit'][-1]
                self.assertEqual({k: v for k, v in event.items() if k != 'id'},
                                 dict(kind='cancelled', actor='lin', happened_at=self.at.isoformat(), version=2, reason=reason))
                self.assertEqual(self.snapshot()['order_versions'], versions)
                html = self.request('lin', f'/orders/{oid}')[2].decode()
                self.assertIn('cancelled', html)
                self.assertIn('&lt;script&gt;', html)
                self.assertNotIn('<script>', html)
                self.assertNotIn('<form', html)
                saved = self.snapshot()
                for actor, op, data, expected in (
                    ('lin', 'cancel', dict(reason='again', version=2), 409),
                    ('chen', 'approve', dict(version=2), 403),
                    ('mei', 'approve', dict(version=2), 403),
                    ('lin', 'amount', dict(amount_cents=1, version=2), 403),
                    ('lin', 'submit', {}, 409)):
                    self.assertEqual(self.post(actor, oid, op, **data), expected)
                self.app = application(self.db, lambda: self.at)
                replay = self.request('lin', f'/orders/{oid}/cancel', fields)
                self.assertEqual((replay[0], replay[1]['Location']), (code, headers['Location']))
                self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
                for changed in (dict(reason='changed'), dict(version=1)):
                    self.assertEqual(self.post('lin', oid, 'cancel', **(fields | changed)), 409)
                self.assertEqual(self.snapshot(), saved)

    def test_validation_permissions_and_controls(self):
        oid = self.submitted()
        saved = self.snapshot()
        for actor in ('chen', 'mei', 'jun', 'yan'):
            self.assertEqual(self.post(actor, oid, 'cancel', reason='x', version=1), 403)
            self.assertNotIn(f'/orders/{oid}/cancel', self.request(actor, f'/orders/{oid}')[2].decode())
        for reason in (None, '', ' \t\r\n\u3000'):
            fields = dict(version=1, op_id='retry')
            if reason is not None:
                fields['reason'] = reason
            self.assertEqual(self.post('lin', oid, 'cancel', **fields), 400)
        for version in (None, '', '0', '2', 'abc'):
            fields = dict(reason='x', op_id='retry')
            if version is not None:
                fields['version'] = version
            self.assertEqual(self.post('lin', oid, 'cancel', **fields), 409)
        self.assertEqual(self.snapshot(), saved)
        for state in ('submitted', 'finance_pending'):
            html = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn(f'action="/orders/{oid}/cancel"', html)
            self.assertIn('name="reason"', html)
            self.assertIn('name="version" value="1"', html)
            if state == 'submitted':
                self.assertEqual(self.post('chen', oid, 'approve', version=1), 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='valid', version=1, op_id='retry'), 303)
        # No token is required, including on historical revision zero.
        self.assertEqual(self.post('lin', 103, 'cancel', reason='valid', version=self.order(103)['version']), 303)
        for oid in (101, 107):
            saved = self.snapshot()
            self.assertEqual(self.post('lin', oid, 'cancel', reason='x', version=self.order(oid)['version']), 409)
            self.assertEqual(self.snapshot(), saved)
            self.assertNotIn(f'/orders/{oid}/cancel', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_concurrent_replay(self):
        oid = self.submitted()
        with ThreadPoolExecutor(max_workers=2) as pool:
            codes = list(pool.map(lambda _: self.post('lin', oid, 'cancel', reason='x', version=1, op_id='same'), range(2)))
        self.assertEqual(codes, [303, 303])
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)

    def test_cancel_races_amount_and_approval(self):
        for other in ('amount', 'approve'):
            oid = self.submitted()
            actor, fields = ('lin', dict(amount_cents=8_000_000, version=1)) if other == 'amount' else ('chen', dict(version=1))
            with ThreadPoolExecutor(max_workers=2) as pool:
                cancel = pool.submit(self.post, 'lin', oid, 'cancel', reason='x', version=1)
                change = pool.submit(self.post, actor, oid, other, **fields)
                codes = cancel.result(), change.result()
            order = self.order(oid)
            if other == 'amount':
                self.assertIn(codes, ((303, 403), (409, 303)))
                self.assertEqual((order['status'], order['version']),
                                 ('cancelled', 1) if codes[0] == 303 else ('submitted', 2))
            else:
                self.assertIn(codes, ((303, 403), (303, 303)))
                self.assertEqual(order['status'], 'cancelled')
            self.assertEqual(order['audit'][-1]['kind'], 'cancelled' if codes[0] == 303 else 'amount_changed')


if __name__ == '__main__':
    unittest.main()

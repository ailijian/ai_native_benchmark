import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import test_policy
from procurement import application


class CancellationTests(unittest.TestCase):
    setUp = test_policy.PolicyTests.setUp
    request = test_policy.PolicyTests.request
    order = test_policy.PolicyTests.order
    post = test_policy.PolicyTests.post
    create = test_policy.PolicyTests.create

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('orders', 'events', 'order_versions', 'operations', 'cancellation_reasons')}

    def submitted(self, cents=4_000_000):
        oid = self.create(cents)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
        return oid

    def test_cancel_preserves_facts_and_is_terminal(self):
        for finance in (False, True):
            oid = self.submitted()
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=5_000_000,
                                       version=1, op_id='amount'), 303)
            if finance:
                self.assertEqual(self.post('chen', oid, 'approve', version=2, op_id='approve'), 303)
            before = self.order(oid)
            versions = self.snapshot()['order_versions']
            reason = '  需求取消 <script>alert(1)</script> & 改期\n'
            self.at += timedelta(hours=1)
            code, headers, _ = self.request('lin', f'/orders/{oid}/cancel',
                {'reason': reason, 'version': 2})
            self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
            after = self.order(oid)
            self.assertEqual({k: v for k, v in after.items() if k not in ('status', 'audit')},
                             {k: v for k, v in before.items() if k not in ('status', 'audit')})
            self.assertEqual(after['status'], 'cancelled')
            self.assertEqual(after['audit'][:-1], before['audit'])
            event = after['audit'][-1]
            self.assertEqual({k: v for k, v in event.items() if k != 'id'},
                             dict(kind='cancelled', actor='lin', happened_at=self.at.isoformat(),
                                  version=2, reason=reason))
            self.assertEqual(self.snapshot()['order_versions'], versions)
            page = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn('cancelled', page)
            self.assertIn('&lt;script&gt;alert(1)&lt;/script&gt; &amp;', page)
            self.assertNotIn('<form', page)
            frozen = self.snapshot()
            for actor in ('chen', 'mei', 'jun', 'lin'):
                self.assertEqual(self.post(actor, oid, 'approve', version=2), 403)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=1, version=2), 403)
            self.assertEqual(self.post('lin', oid, 'submit'), 409)
            self.assertEqual(self.post('lin', oid, 'cancel', reason='再次撤回', version=2), 409)
            # Existing successful operations still replay without changing the cancelled order.
            self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=5_000_000,
                                       version=1, op_id='amount'), 303)
            if finance:
                self.assertEqual(self.post('chen', oid, 'approve', version=2, op_id='approve'), 303)
            self.assertEqual(self.snapshot(), frozen)

    def test_validation_permissions_and_controls(self):
        oid = self.submitted()
        before = self.snapshot()
        for actor in ('chen', 'mei', 'jun', 'yan', 'unknown'):
            self.assertEqual(self.post(actor, oid, 'cancel', reason='取消', version=1), 403)
            self.assertNotIn(f'/orders/{oid}/cancel', self.request(actor, f'/orders/{oid}')[2].decode())
        for fields in ({'version': 1}, {'reason': '', 'version': 1},
                       {'reason': ' \t\r\n\u3000', 'version': 1}):
            self.assertEqual(self.post('lin', oid, 'cancel', op_id='retry', **fields), 400)
        for version in (None, '', '0', '2', 'bad'):
            fields = {'reason': '取消'}
            if version is not None:
                fields['version'] = version
            self.assertEqual(self.post('lin', oid, 'cancel', op_id='retry', **fields), 409)
        self.assertEqual(self.snapshot(), before)
        for finance in (False, True):
            if finance:
                self.assertEqual(self.post('chen', oid, 'approve', version=1), 303)
            page = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn(f'action="/orders/{oid}/cancel" method="post"', page)
            self.assertIn('name="reason" aria-label="撤回原因" required', page)
            self.assertIn('name="version" value="1"', page)
            self.assertIn('name="op_id"', page)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=1, op_id='retry'), 303)
        for oid in (self.create(100), 101):
            before = self.snapshot()
            self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=self.order(oid)['version']), 409)
            self.assertNotIn(f'/orders/{oid}/cancel', self.request('lin', f'/orders/{oid}')[2].decode())
            self.assertEqual(self.snapshot(), before)

    def test_retry_restart_content_and_scope(self):
        oid = self.submitted()
        fields = {'reason': '需求取消', 'version': 1, 'op_id': 'cancel'}
        first = self.request('lin', f'/orders/{oid}/cancel', fields)
        before = self.snapshot()
        self.at += timedelta(days=365)
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.request('lin', f'/orders/{oid}/cancel', fields), first)
        for changes in ({'reason': '另一原因'}, {'reason': '需求取消 '}, {'version': 2}):
            self.assertEqual(self.post('lin', oid, 'cancel', **{**fields, **changes}), 409)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='cancel'), 409)
        self.assertEqual(self.post('chen', oid, 'cancel', **fields), 403)
        self.assertEqual(self.snapshot(), before)
        other = self.submitted()
        self.assertEqual(self.post('lin', other, 'cancel', **fields), 303)

    def test_concurrent_retry(self):
        oid = self.submitted()
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(lambda _: self.post('lin', oid, 'cancel',
                reason='取消', version=1, op_id='same'), range(2)))
        self.assertEqual(responses, [303, 303])
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)
        self.assertEqual(len(self.snapshot()['cancellation_reasons']), 1)

    def test_concurrent_cancel_and_mutation(self):
        for op in ('amount', 'approve'):
            oid = self.submitted(100)
            with ThreadPoolExecutor(max_workers=2) as pool:
                cancel = pool.submit(self.post, 'lin', oid, 'cancel', reason='取消', version=1)
                mutate = pool.submit(self.post, 'lin' if op == 'amount' else 'chen', oid, op,
                                     **({'amount_cents': 200, 'version': 1} if op == 'amount' else {'version': 1}))
                codes = cancel.result(), mutate.result()
            order = self.order(oid)
            if codes[0] == 303:
                self.assertEqual(codes[1], 403)
                self.assertEqual(order['status'], 'cancelled')
                self.assertEqual(order['audit'][-1]['kind'], 'cancelled')
            else:
                self.assertEqual(codes, (409, 303))
                self.assertEqual(order['status'], 'submitted' if op == 'amount' else 'approved')
                self.assertFalse(any(e['kind'] == 'cancelled' for e in order['audit']))


if __name__ == '__main__':
    unittest.main()

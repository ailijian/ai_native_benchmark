import json
import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor

import test_policy
from procurement import application


class CancellationTests(unittest.TestCase):
    setUp = test_policy.PolicyTests.setUp
    request = test_policy.PolicyTests.request
    post = test_policy.PolicyTests.post
    order = test_policy.PolicyTests.order
    create = test_policy.PolicyTests.create
    snapshot = test_policy.PolicyTests.snapshot

    def pending(self, finance=False):
        oid = self.create(5_000_000)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
        if finance:
            self.assertEqual(self.post('chen', oid, 'approve', version=1, op_id='approve'), 303)
        return oid

    def test_cancel_preserves_facts_and_is_terminal(self):
        for finance in (False, True):
            oid = self.pending(finance)
            before, history = self.order(oid), self.snapshot()
            reason = '  预算调整 <script>alert(1)</script>\n'
            code, headers, _ = self.request('lin', f'/orders/{oid}/cancel',
                                            {'reason': reason, 'version': 1})
            self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
            after = self.order(oid)
            self.assertEqual({k: v for k, v in after.items() if k not in ('audit', 'status')},
                             {k: v for k, v in before.items() if k not in ('audit', 'status')})
            self.assertEqual(after['status'], 'cancelled')
            self.assertEqual(after['audit'][:-1], before['audit'])
            self.assertEqual({k: v for k, v in after['audit'][-1].items() if k != 'id'},
                             {'kind': 'cancelled', 'actor': 'lin', 'version': 1,
                              'reason': reason, 'happened_at': self.at.isoformat()})
            self.assertEqual(self.snapshot()['order_versions'], history['order_versions'])
            html = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn('cancelled', html)
            self.assertIn('&lt;script&gt;', html)
            self.assertNotIn('<script>', html)
            self.assertNotIn('<form', html)
            frozen = self.order(oid), self.snapshot()
            self.assertEqual(self.post('lin', oid, 'cancel', reason='再撤回', version=1), 409)
            self.assertEqual(self.post('lin', oid, 'submit'), 409)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=1), 403)
            for actor in ('chen', 'mei', 'jun'):
                self.assertEqual(self.post(actor, oid, 'approve', version=1), 403)
            # Older successful operations still replay without changing the cancelled order.
            self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
            self.assertEqual((self.order(oid), self.snapshot()), frozen)

    def test_validation_permissions_and_controls(self):
        oid = self.pending()
        before = self.order(oid), self.snapshot()
        for actor in ('chen', 'mei', 'yan', 'jun', 'unknown'):
            self.assertEqual(self.post(actor, oid, 'cancel', reason='取消', version=1), 403)
            self.assertNotIn(f'/orders/{oid}/cancel', self.request(actor, f'/orders/{oid}')[2].decode())
        for fields in ({'version': 1}, {'version': 1, 'reason': ''},
                       {'version': 1, 'reason': ' \t\r\n\u3000'}):
            self.assertEqual(self.post('lin', oid, 'cancel', **fields), 400)
        for version in (None, '', '0', '2', 'abc'):
            fields = {'reason': '取消'}
            if version is not None:
                fields['version'] = version
            self.assertEqual(self.post('lin', oid, 'cancel', **fields), 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        html = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn(f'action="/orders/{oid}/cancel" method="post"', html)
        self.assertIn('name="reason" required', html)
        self.assertIn('name="version" value="1"', html)
        for target in (107, 101):  # legacy draft and completed order
            self.assertEqual(self.post('lin', target, 'cancel', reason='取消', version=0), 409)
            self.assertNotIn(f'/orders/{target}/cancel', self.request('lin', f'/orders/{target}')[2].decode())
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=6_000_000), 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=1), 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=2), 303)
        self.assertEqual(self.order(oid)['audit'][-1]['version'], 2)

    def test_concurrent_replay_conflicts_and_restart(self):
        oid = self.pending(True)
        fields = {'reason': '取消', 'version': 1, 'op_id': 'cancel'}
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(list(pool.map(lambda _: self.post('lin', oid, 'cancel', **fields), range(2))), [303, 303])
        before = self.order(oid), self.snapshot()
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', oid, 'cancel', **fields), 303)
        for change in ({'reason': '取消 '}, {'version': 2}, {'reason': ''}):
            self.assertEqual(self.post('lin', oid, 'cancel', **{**fields, **change}), 409)
        self.assertEqual(self.post('chen', oid, 'cancel', **fields), 403)
        self.assertEqual(self.post('lin', oid, 'submit', **fields), 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in before[0]['audit']), 1)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM cancellation_reasons').fetchone()[0], 1)
        other = self.pending()
        self.assertEqual(self.post('lin', other, 'cancel', **fields), 303)

    def test_concurrent_cancel_with_revision_or_approval(self):
        for op, actor, fields in (('amount', 'lin', {'amount_cents': 6_000_000}),
                                  ('approve', 'mei', {})):
            oid = self.pending(True)
            with ThreadPoolExecutor(max_workers=2) as pool:
                cancel = pool.submit(self.post, 'lin', oid, 'cancel', reason='取消', version=1)
                other = pool.submit(self.post, actor, oid, op, version=1, **fields)
                outcomes = cancel.result(), other.result()
            self.assertIn(outcomes, ((303, 403), (409, 303)))
            order = self.order(oid)
            self.assertEqual(order['status'], 'cancelled' if outcomes[0] == 303 else
                             'submitted' if op == 'amount' else 'approved')
            self.assertEqual(sum(e['kind'] == 'cancelled' for e in order['audit']), int(outcomes[0] == 303))


if __name__ == '__main__':
    unittest.main()

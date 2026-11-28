import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from procurement import application
import test_policy


class CancellationTests(unittest.TestCase):
    setUp = test_policy.PolicyTests.setUp
    request = test_policy.PolicyTests.request
    order = test_policy.PolicyTests.order
    post = test_policy.PolicyTests.post
    create = test_policy.PolicyTests.create
    snapshot = test_policy.PolicyTests.snapshot

    def test_cancel_preserves_facts_and_is_terminal(self):
        for finance in (False, True):
            oid = self.create(6_000_000)
            self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=7_000_000), 303)
            if finance:
                self.assertEqual(self.post('chen', oid, 'approve', version=2, op_id='sign'), 303)
            before, facts = self.order(oid), self.snapshot()
            reason = '  需求取消 <script> & 财务调整\n'
            fields = dict(reason=reason, version=2, op_id='cancel')
            code, headers, _ = self.request('lin', f'/orders/{oid}/cancel', fields)
            self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
            after = self.order(oid)
            self.assertEqual({k: v for k, v in before.items() if k not in ('status', 'audit')},
                             {k: v for k, v in after.items() if k not in ('status', 'audit')})
            self.assertEqual(after['status'], 'cancelled')
            self.assertEqual(after['audit'][:-1], before['audit'])
            event = after['audit'][-1]
            self.assertEqual({k: event[k] for k in ('kind', 'actor', 'version', 'reason', 'happened_at')},
                             dict(kind='cancelled', actor='lin', version=2, reason=reason, happened_at=self.at.isoformat()))
            self.assertIsNotNone(datetime.fromisoformat(event['happened_at']).utcoffset())
            self.assertEqual(self.snapshot()['order_versions'], facts['order_versions'])
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.request('lin', f'/orders/{oid}/cancel', fields)[:2], (code, headers))
            for changed in (dict(fields, reason='不同原因'), dict(fields, version=1)):
                self.assertEqual(self.request('lin', f'/orders/{oid}/cancel', changed)[0], 409)
            self.assertEqual(self.post('lin', oid, 'cancel', reason=reason, version=2), 409)
            self.assertEqual(self.post('lin', oid, 'submit'), 409)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=1, version=2), 403)
            for actor in ('chen', 'mei', 'jun'):
                self.assertEqual(self.post(actor, oid, 'approve', version=2), 403)
            # Historical successes still replay without reviving the order.
            self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
            if finance:
                self.assertEqual(self.post('chen', oid, 'approve', version=2, op_id='sign'), 303)
            self.assertEqual(self.order(oid), after)
            html = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn('cancelled', html)
            self.assertIn('&lt;script&gt; &amp;', html)
            self.assertNotIn('<form', html)

    def test_cancel_keeps_april_and_may_policy_after_restart(self):
        for at, limit in ((datetime(2027, 4, 1, tzinfo=timezone.utc), 2_000_000),
                          (datetime(2027, 5, 1, tzinfo=timezone.utc), 2_500_000)):
            self.at = at
            oid = self.create(limit)
            self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
            self.assertEqual(self.post('chen', oid, 'approve', version=1), 303)
            self.assertEqual(self.order(oid)['status'], 'finance_pending')
            self.at = datetime(2028, 1, 1, tzinfo=timezone.utc)
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=1, op_id='cancel'), 303)
            before = self.order(oid), self.snapshot()
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
            self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=1, op_id='cancel'), 303)
            self.assertEqual((self.order(oid), self.snapshot()), before)
            self.assertEqual(self.order(oid)['threshold_cents'], limit)
            self.assertIn(f'{limit // 100} 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_validation_permissions_and_form(self):
        oid = self.create(100)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=0), 409)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        before = self.order(oid), self.snapshot()
        for actor in ('chen', 'mei', 'yan', 'jun', 'unknown'):
            self.assertEqual(self.post(actor, oid, 'cancel', reason='取消', version=1), 403)
            self.assertNotIn(f'/orders/{oid}/cancel', self.request(actor, f'/orders/{oid}')[2].decode())
        for fields in ({}, {'reason': ''}, {'reason': ' \t\r\n\u3000'}):
            self.assertEqual(self.post('lin', oid, 'cancel', version=1, op_id='retry', **fields), 400)
        for fields in ({}, {'version': ''}, {'version': 'wrong'}, {'version': 0}, {'version': 2}):
            self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', **fields), 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        html = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn(f'action="/orders/{oid}/cancel" method="post"', html)
        self.assertIn('name="reason"', html)
        self.assertIn('name="version" value="1"', html)
        self.assertIn('name="op_id"', html)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=1, op_id='retry'), 303)
        oid = self.create(100)
        self.post('lin', oid, 'submit')
        self.post('chen', oid, 'approve', version=1)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=1), 409)

    def test_concurrent_retry_and_competing_writes(self):
        for competing in ('cancel', 'amount', 'approve'):
            oid = self.create(100)
            self.post('lin', oid, 'submit')
            def cancel():
                return self.post('lin', oid, 'cancel', reason='取消', version=1, op_id='once')
            with ThreadPoolExecutor(max_workers=2) as pool:
                first = pool.submit(cancel)
                if competing == 'cancel':
                    second = pool.submit(cancel)
                elif competing == 'amount':
                    second = pool.submit(self.post, 'lin', oid, 'amount', amount_cents=200, version=1)
                else:
                    second = pool.submit(self.post, 'chen', oid, 'approve', version=1)
                results = first.result(), second.result()
            order = self.order(oid)
            if competing == 'cancel':
                self.assertEqual(results, (303, 303))
            else:
                self.assertIn(results, ((303, 403), (409, 303)))
            self.assertEqual(sum(e['kind'] == 'cancelled' for e in order['audit']), int(results[0] == 303))
            if results[0] == 303:
                self.assertEqual((order['status'], order['version']), ('cancelled', 1))
            with sqlite3.connect(self.db) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM operations WHERE order_id=? AND op_id='once'", (oid,)).fetchone()[0], int(results[0] == 303))


if __name__ == '__main__':
    unittest.main()

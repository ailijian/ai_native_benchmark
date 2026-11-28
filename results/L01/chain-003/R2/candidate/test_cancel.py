import shutil
import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from procurement import application
from test_policy import PolicyTests as Helpers


class CancellationTests(unittest.TestCase):
    setUp = Helpers.setUp
    request = Helpers.request
    order = Helpers.order
    post = Helpers.post
    create = Helpers.create
    snapshot = Helpers.snapshot

    def pending(self, finance=False):
        oid = self.create(6_000_000)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=7_000_000), 303)
        if finance:
            self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        return oid

    def test_cancel_preserves_facts_and_renders_reason(self):
        for finance in (False, True):
            oid = self.pending(finance)
            before = self.order(oid)
            facts = self.snapshot()
            reason = '  预算调整 <script>alert(1)</script>\n保留原文  '
            code, headers, _ = self.request('lin', f'/orders/{oid}/cancel',
                                            dict(reason=reason, version=2))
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
            self.assertEqual(self.snapshot()['order_versions'], facts['order_versions'])
            html = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn('cancelled', html)
            self.assertIn('&lt;script&gt;', html)
            self.assertNotIn('<script>', html)
            self.assertNotIn('<form', html)
            frozen = self.order(oid), self.snapshot()
            for actor, op, fields, code in (
                ('lin', 'cancel', dict(reason='再次', version=2), 409),
                ('lin', 'submit', {}, 409),
                ('lin', 'amount', dict(amount_cents=1, version=2), 403),
                ('chen', 'approve', dict(version=2), 403),
                ('mei', 'approve', dict(version=2), 403),
            ):
                self.assertEqual(self.post(actor, oid, op, **fields), code)
            self.assertEqual((self.order(oid), self.snapshot()), frozen)

    def test_validation_and_controls(self):
        oid = self.pending()
        frozen = self.order(oid), self.snapshot()
        for actor in ('chen', 'mei', 'jun', 'yan', 'unknown'):
            self.assertEqual(self.post(actor, oid, 'cancel', reason='理由', version=2), 403)
            self.assertNotIn(f'action="/orders/{oid}/cancel"', self.request(actor, f'/orders/{oid}')[2].decode())
        for fields in ({'version': 2}, {'version': 2, 'reason': ''},
                       {'version': 2, 'reason': ' \t\n\u3000'}):
            self.assertEqual(self.post('lin', oid, 'cancel', **fields), 400)
        for fields in ({}, {'version': ''}, {'version': 1}, {'version': 'abc'}):
            self.assertEqual(self.post('lin', oid, 'cancel', reason='理由', **fields), 409)
        self.assertEqual((self.order(oid), self.snapshot()), frozen)
        for finance in (False, True):
            if finance:
                self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
            html = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn(f'action="/orders/{oid}/cancel" method="post"', html)
            self.assertIn('name="version" value="2"', html)
            self.assertIn('name="reason"', html)
            self.assertIn('required', html)
        for oid in (self.create(100), 101):
            before = self.order(oid)
            self.assertEqual(self.post('lin', oid, 'cancel', reason='理由', version=before['version']), 409)
            self.assertEqual(self.order(oid), before)
            self.assertNotIn(f'action="/orders/{oid}/cancel"', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_retry_conflicts_and_restart(self):
        oid = self.pending()
        fields = dict(reason='撤回', version=2, op_id='cancel-once')
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: self.request('lin', f'/orders/{oid}/cancel', fields), range(4)))
        self.assertEqual([(r[0], r[1]['Location']) for r in results], [(303, f'/orders/{oid}')] * 4)
        frozen = self.order(oid), self.snapshot()
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', oid, 'cancel', **fields), 303)
        for changed in (dict(reason='其他'), dict(version=1), dict(extra='changed')):
            self.assertEqual(self.post('lin', oid, 'cancel', **{**fields, **changed}), 409)
        self.assertEqual(self.post('chen', oid, 'cancel', **fields), 403)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='cancel-once'), 409)
        # Earlier successes still replay without changing the terminal state.
        self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
        self.assertEqual((self.order(oid), self.snapshot()), frozen)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)

    def test_concurrent_amount_and_final_approval(self):
        for other in ('amount', 'approve'):
            oid = self.pending(finance=True)
            with ThreadPoolExecutor(max_workers=2) as pool:
                cancel = pool.submit(self.post, 'lin', oid, 'cancel', reason='理由', version=2)
                competing = pool.submit(self.post, 'lin' if other == 'amount' else 'mei', oid,
                                         other, version=2, **({'amount_cents': 800} if other == 'amount' else {}))
                codes = cancel.result(), competing.result()
            order = self.order(oid)
            if codes[0] == 303:
                self.assertEqual(codes[1], 403)
                self.assertEqual(order['status'], 'cancelled')
            else:
                self.assertEqual(codes, (409, 303))
                self.assertEqual(order['status'], 'submitted' if other == 'amount' else 'approved')
                self.assertFalse(any(e['kind'] == 'cancelled' for e in order['audit']))

    def test_live_copy_migration_keeps_existing_tables(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        def rows():
            with sqlite3.connect(self.db) as db:
                return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                        for table in ('orders', 'events', 'order_versions', 'operations')}
        before = rows()
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(rows(), before)
        oid = self.pending()
        self.assertEqual(self.post('lin', oid, 'cancel', version=2, reason='理由'), 303)


# Keep the imported helper class out of unittest discovery in this module.
del Helpers

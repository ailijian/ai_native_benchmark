import shutil
import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path

from procurement import application
import test_policy


class CancellationTests(unittest.TestCase):
    setUp = test_policy.PolicyTests.setUp
    request = test_policy.PolicyTests.request
    order = test_policy.PolicyTests.order
    post = test_policy.PolicyTests.post
    create = test_policy.PolicyTests.create
    snapshot = test_policy.PolicyTests.snapshot

    def test_cancel_preserves_facts_and_terminal_state(self):
        for finance in (False, True):
            with self.subTest(finance=finance):
                oid = self.create(6_000_000)
                self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
                self.assertEqual(self.post('lin', oid, 'amount', amount_cents=7_000_000), 303)
                if finance:
                    self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
                before, facts = self.order(oid), self.snapshot()
                reason = '  预算调整 <script>alert(1)</script>\n'
                code, headers, _ = self.request('lin', f'/orders/{oid}/cancel',
                    {'reason': reason, 'version': 2})
                self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
                after = self.order(oid)
                self.assertEqual({**after, 'status': before['status'], 'audit': before['audit']}, before)
                self.assertEqual(after['status'], 'cancelled')
                self.assertEqual(after['audit'][:-1], before['audit'])
                event = after['audit'][-1]
                self.assertEqual({k: v for k, v in event.items() if k != 'id'},
                    dict(kind='cancelled', actor='lin', version=2, reason=reason,
                         happened_at=self.at.isoformat()))
                self.assertEqual(self.snapshot()['order_versions'], facts['order_versions'])
                page = self.request('lin', f'/orders/{oid}')[2].decode()
                self.assertIn('cancelled', page)
                self.assertIn('&lt;script&gt;', page)
                self.assertNotIn('<script>', page)
                self.assertNotIn('<form', page)
                frozen = self.order(oid), self.snapshot()
                for actor, op, fields, code in (
                    ('lin', 'cancel', {'version': 2, 'reason': 'again'}, 409),
                    ('lin', 'submit', {}, 409),
                    ('lin', 'amount', {'amount_cents': 1}, 403),
                    ('chen', 'approve', {'version': 2}, 403),
                    ('mei', 'approve', {'version': 2}, 403),
                ):
                    self.assertEqual(self.post(actor, oid, op, **fields), code)
                self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
                self.assertEqual((self.order(oid), self.snapshot()), frozen)

    def test_validation_permissions_and_controls(self):
        oid = self.create(6_000_000)
        self.assertNotIn('/cancel', self.request('lin', f'/orders/{oid}')[2].decode())
        self.assertEqual(self.post('lin', oid, 'cancel', version=0, reason='取消'), 409)
        self.assertEqual(self.post('lin', 101, 'cancel', version=0, reason='取消'), 409)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn(f'action="/orders/{oid}/cancel" method="post"', page)
        self.assertIn('name="reason" required', page)
        self.assertIn('name="version" value="1"', page)
        before = self.order(oid), self.snapshot()
        for actor in ('chen', 'mei', 'jun', 'yan', 'unknown'):
            self.assertEqual(self.post(actor, oid, 'cancel', version=1, reason='取消'), 403)
            self.assertNotIn('/cancel', self.request(actor, f'/orders/{oid}')[2].decode())
        for reason in (None, '', ' \t\n\r', '\u3000\u00a0'):
            fields = {'version': 1}
            if reason is not None:
                fields['reason'] = reason
            self.assertEqual(self.post('lin', oid, 'cancel', **fields), 400)
        for version in (None, '', 0, 2, 'bad'):
            fields = {'reason': '取消'}
            if version is not None:
                fields['version'] = version
            self.assertEqual(self.post('lin', oid, 'cancel', **fields), 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)

    def test_retry_restart_and_concurrency(self):
        oid = self.create(6_000_000)
        self.post('lin', oid, 'submit')
        fields = dict(reason='取消', version=1, op_id='cancel')
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.request('lin', f'/orders/{oid}/cancel', fields), range(2)))
        self.assertEqual([(r[0], r[1]['Location']) for r in results], [(303, f'/orders/{oid}')] * 2)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)
        before = self.order(oid), self.snapshot()
        self.at += timedelta(days=365)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', oid, 'cancel', **fields), 303)
        for changed in ({'reason': '取消 '}, {'version': 2}, {'extra': 'x'}):
            self.assertEqual(self.post('lin', oid, 'cancel', **{**fields, **changed}), 409)
        self.assertEqual(self.post('lin', oid, 'submit', **fields), 409)
        self.assertEqual(self.post('chen', oid, 'cancel', **fields), 403)
        self.assertEqual((self.order(oid), self.snapshot()), before)

    def test_races_with_revision_and_approval(self):
        for op in ('amount', 'approve'):
            oid = self.create(100)
            self.post('lin', oid, 'submit')
            with ThreadPoolExecutor(max_workers=2) as pool:
                cancel = pool.submit(self.post, 'lin', oid, 'cancel', version=1, reason='取消')
                other = pool.submit(self.post, 'lin' if op == 'amount' else 'chen', oid, op,
                                    version=1, **({'amount_cents': 200} if op == 'amount' else {}))
                codes = cancel.result(), other.result()
            self.assertIn(codes, ((303, 403), (409, 303)))
            order = self.order(oid)
            self.assertEqual(order['status'], 'cancelled' if codes[0] == 303 else
                             ('submitted' if op == 'amount' else 'approved'))
            self.assertEqual(sum(e['kind'] == 'cancelled' for e in order['audit']), int(codes[0] == 303))

    def test_upgrade_preserves_real_database_copies(self):
        for filename in ('handoff.sqlite3', 'live.sqlite3'):
            shutil.copyfile(Path(__file__).with_name(filename), self.db)
            before = self.snapshot()
            for _ in range(2):
                self.app = application(self.db, lambda: self.at)
                self.assertEqual(self.snapshot(), before)
            with sqlite3.connect(self.db) as db:
                self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
                self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])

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


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join((app or self.app)(env, lambda code, headers: response.append((int(code[:3]), dict(headers)))))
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

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('events', 'order_versions', 'operations')}

    def test_migration_preserves_handoff_and_restarts(self):
        # Exercise the supplied database itself via a copy, including its odd historical revision zero.
        original = Path(__file__).with_name('handoff.sqlite3')
        shutil.copyfile(original, self.db)
        # A successful request recorded by the legacy service must still replay.
        with sqlite3.connect(self.db) as db:
            db.execute('INSERT INTO operations VALUES(?,?,?,?)',
                       (109, 'chen', 'legacy-sign', json.dumps(['approve', {}], sort_keys=True)))
        before = self.snapshot()
        with sqlite3.connect(self.db) as db:
            orders = db.execute('SELECT * FROM orders ORDER BY id').fetchall()
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.snapshot(), before)
        with sqlite3.connect(self.db) as db:
            self.assertEqual([row[:-1] for row in db.execute('SELECT * FROM orders ORDER BY id')], orders)
        for row in orders:
            self.assertEqual(self.order(row[0])['threshold_cents'], None if row[6] == 'draft' else 5_000_000)
        self.assertEqual(self.order(101)['version'], 0)
        self.assertEqual(self.post('chen', 109, 'approve', op_id='legacy-sign'), 303)
        self.assertEqual(self.post('chen', 109, 'approve', op_id='legacy-sign', version=1), 409)
        self.assertEqual(self.snapshot(), before)
        self.assertIn('50000 元', self.request('lin', '/orders/101')[2].decode())

    def test_boundary_and_inclusive_amounts(self):
        for offset, limit in ((-1, 5_000_000), (0, 3_000_000), (1, 3_000_000)):
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(offset=offset, cents=cents):
                    self.at = datetime(2026, 12, 31, 16, tzinfo=timezone.utc) + timedelta(microseconds=offset)
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved' if cents < limit else 'finance_pending')

    def test_legacy_draft_and_failed_submission(self):
        self.assertIsNone(self.order(107)['threshold_cents'])
        self.assertEqual(self.post('chen', 107, 'submit'), 403)
        self.assertIsNone(self.order(107)['threshold_cents'])
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.order(107)['threshold_cents'], 3_000_000)
        self.assertIn('30000 元', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('chen', 107, 'approve'), 303)
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.order(105)['status'], 'approved')

    def test_revisions_keep_policy_and_reject_stale_approval(self):
        for oid, limit in ((106, 5_000_000), (107, 3_000_000)):
            if oid == 107:
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
            for version, cents in ((2, limit), (3, limit - 1)):
                self.assertEqual(self.post('lin', oid, 'amount', amount_cents=cents), 303)
                self.app = application(self.db, lambda: self.at)
                before = self.order(oid), self.snapshot()
                for fields in ({}, {'version': version - 1}):
                    self.assertEqual(self.post('chen', oid, 'approve', **fields), 409)
                    self.assertEqual((self.order(oid), self.snapshot()), before)
                self.assertEqual(self.order(oid)['threshold_cents'], limit)
                self.assertEqual(self.post('chen', oid, 'approve', version=version), 303)
                self.assertEqual(self.order(oid)['status'], 'finance_pending' if cents == limit else 'approved')
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=1), 403)

    def test_permissions_noop_and_retry(self):
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)
        before = self.order(107), self.snapshot()
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=4_000_000), 303)
        self.assertEqual((self.order(107), self.snapshot()), before)
        for actor in ('lin', 'fang', 'mei'):
            self.assertEqual(self.post(actor, 107, 'approve'), 403)
        self.assertEqual(self.post('jun', 107, 'approve', op_id='head'), 303)
        self.assertEqual(self.post('jun', 107, 'approve'), 403)
        self.assertEqual(self.post('mei', 107, 'approve', op_id='finance'), 303)
        before = self.order(107), self.snapshot()
        self.at += timedelta(days=365)
        self.app = application(self.db, lambda: self.at)
        for actor, op, token in (('lin', 'submit', 'submit'), ('jun', 'approve', 'head'), ('mei', 'approve', 'finance')):
            self.assertEqual(self.post(actor, 107, op, op_id=token), 303)
            self.assertEqual(self.post(actor, 107, op, op_id=token, version=1), 409)
        self.assertEqual((self.order(107), self.snapshot()), before)
        oid = self.create(4_000_000, 'jun')
        self.assertEqual(self.post('jun', oid, 'submit'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 403)

    def test_april_department_time_and_amount_boundaries(self):
        boundary = datetime(2027, 3, 31, 16, tzinfo=timezone.utc)
        for zone in (timezone.utc, timezone(timedelta(hours=8))):
            for offset in (-1, 0, 1):
                for actor, head in (('lin', 'chen'), ('yan', 'fang'), ('mei', None)):
                    limit = 2_000_000 if actor == 'lin' and offset >= 0 else 3_000_000
                    for cents in (limit - 1, limit, limit + 1):
                        with self.subTest(zone=zone, offset=offset, actor=actor, cents=cents):
                            self.at = boundary - timedelta(days=100)
                            oid = self.create(cents, actor)
                            self.assertIsNone(self.order(oid)['threshold_cents'])
                            self.at = (boundary + timedelta(microseconds=offset)).astimezone(zone)
                            self.assertEqual(self.post(actor, oid, 'submit'), 303)
                            self.assertEqual(self.order(oid)['threshold_cents'], limit)
                            self.assertIn(f'{limit // 100} 元', self.request(actor, f'/orders/{oid}')[2].decode())
                            if head:
                                self.assertEqual(self.post(head, oid, 'approve'), 303)
                                self.assertEqual(self.order(oid)['status'],
                                                 'approved' if cents < limit else 'finance_pending')

    def test_may_department_time_and_amount_boundaries(self):
        boundary = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)
        for zone in (timezone.utc, timezone(timedelta(hours=8))):
            for offset in (-1, 0, 1):
                for actor, head in (('lin', 'chen'), ('yan', 'fang'), ('mei', None)):
                    limit = (2_000_000 if offset < 0 else 2_500_000) if actor == 'lin' else 3_000_000
                    for cents in (limit - 1, limit, limit + 1):
                        with self.subTest(zone=zone, offset=offset, actor=actor, cents=cents):
                            self.at = boundary - timedelta(days=100)
                            oid = self.create(cents, actor)
                            self.assertIsNone(self.order(oid)['threshold_cents'])
                            self.at = (boundary + timedelta(microseconds=offset)).astimezone(zone)
                            self.assertEqual(self.post(actor, oid, 'submit'), 303)
                            self.assertEqual(self.order(oid)['threshold_cents'], limit)
                            self.assertIn(f'{limit // 100} 元', self.request(actor, f'/orders/{oid}')[2].decode())
                            if head:
                                self.assertEqual(self.post(head, oid, 'approve'), 303)
                                self.assertEqual(self.order(oid)['status'],
                                                 'approved' if cents < limit else 'finance_pending')

    def test_april_locked_policy_revisions_restart_and_replay(self):
        for submitted, limit in ((datetime(2026, 12, 1, tzinfo=timezone.utc), 5_000_000),
                                 (datetime(2027, 3, 1, tzinfo=timezone.utc), 3_000_000),
                                 (datetime(2027, 4, 1, tzinfo=timezone.utc), 2_000_000),
                                 (datetime(2027, 5, 1, tzinfo=timezone.utc), 2_500_000)):
            with self.subTest(limit=limit):
                self.at = submitted
                oid = self.create(limit)
                self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
                self.assertEqual(self.post('jun', oid, 'approve', version=1, op_id='head'), 303)
                self.at = datetime(2028, 1, 1, tzinfo=timezone.utc)
                self.app = application(self.db, lambda: self.at)
                before = self.order(oid), self.snapshot()
                self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
                self.assertEqual(self.post('jun', oid, 'approve', version=1, op_id='head'), 303)
                self.assertEqual(self.post('lin', oid, 'submit', op_id='submit', version=1), 409)
                self.assertEqual(self.post('jun', oid, 'approve', version=1), 403)
                self.assertEqual((self.order(oid), self.snapshot()), before)
                self.assertEqual(self.post('lin', oid, 'amount', amount_cents=limit - 1, version=1, op_id='edit'), 303)
                self.app = application(self.db, lambda: self.at)
                before = self.order(oid), self.snapshot()
                self.assertEqual(self.post('lin', oid, 'amount', amount_cents=limit - 1, version=1, op_id='edit'), 303)
                for actor, fields, expected in (('lin', {'version': 2}, 403),
                                                ('fang', {'version': 2}, 403),
                                                ('chen', {}, 409),
                                                ('chen', {'version': 1}, 409)):
                    self.assertEqual(self.post(actor, oid, 'approve', **fields), expected)
                self.assertEqual((self.order(oid), self.snapshot()), before)
                self.assertEqual(self.order(oid)['threshold_cents'], limit)
                self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
                self.assertEqual(self.order(oid)['status'], 'approved')
                with sqlite3.connect(self.db) as db:
                    self.assertEqual(db.execute('SELECT version, amount_cents FROM order_versions WHERE order_id=? ORDER BY version',
                                                (oid,)).fetchall(), [(0, limit), (1, limit), (2, limit - 1)])

    def test_old_draft_failed_submit_then_april_finance(self):
        self.at = datetime(2027, 3, 31, 15, 59, 59, tzinfo=timezone.utc)
        self.assertEqual(self.post('chen', 107, 'submit', op_id='failed'), 403)
        self.assertIsNone(self.order(107)['threshold_cents'])
        self.at += timedelta(seconds=1)
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.order(107)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=2_000_000), 303)
        self.assertEqual(self.post('jun', 107, 'approve', version=2), 303)
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.at += timedelta(days=365)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('jun', 107, 'approve', version=2), 403)
        self.assertEqual(self.post('mei', 107, 'approve', version=2), 303)
        self.assertEqual(self.order(107)['status'], 'approved')
        self.assertEqual(self.order(107)['threshold_cents'], 2_000_000)

    def test_may_failed_submit_and_cancellation_replay(self):
        self.at = datetime(2027, 4, 30, 15, 59, 59, tzinfo=timezone.utc)
        before = self.order(107), self.snapshot()
        self.assertEqual(self.post('chen', 107, 'submit', op_id='submit'), 403)
        self.assertEqual((self.order(107), self.snapshot()), before)
        self.at += timedelta(seconds=1)
        with ThreadPoolExecutor(max_workers=2) as pool:
            codes = list(pool.map(lambda _: self.post('lin', 107, 'submit', op_id='submit'), range(2)))
        self.assertEqual(codes, [303, 303])
        self.assertEqual(self.order(107)['threshold_cents'], 2_500_000)
        self.assertEqual(sum(e['kind'] == 'submitted' for e in self.order(107)['audit']), 1)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=2_500_000, version=1, op_id='edit'), 303)
        self.assertEqual(self.post('jun', 107, 'approve', version=2, op_id='head'), 303)
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.assertEqual(self.post('jun', 107, 'approve', version=2), 403)
        self.assertIn('/107/cancel', self.request('lin', '/orders/107')[2].decode())
        reason = '五月撤回 <test>'
        self.assertEqual(self.post('lin', 107, 'cancel', reason=reason, version=2, op_id='cancel'), 303)
        before = self.order(107), self.snapshot()
        self.at += timedelta(days=365)
        self.app = application(self.db, lambda: self.at)
        for actor, op, fields in (
                ('lin', 'submit', dict(op_id='submit')),
                ('lin', 'amount', dict(amount_cents=2_500_000, version=1, op_id='edit')),
                ('jun', 'approve', dict(version=2, op_id='head')),
                ('lin', 'cancel', dict(reason=reason, version=2, op_id='cancel'))):
            self.assertEqual(self.post(actor, 107, op, **fields), 303)
        self.assertEqual(self.post('lin', 107, 'cancel', reason='changed', version=2, op_id='cancel'), 409)
        self.assertEqual(self.post('mei', 107, 'approve', version=2), 403)
        self.assertEqual((self.order(107), self.snapshot()), before)
        page = self.request('lin', '/orders/107')[2].decode()
        self.assertIn('25000 元', page)
        self.assertIn('&lt;test&gt;', page)
        self.assertNotIn('<form', page)

    def test_live_may_upgrade_preserves_all_rows_and_successful_replays(self):
        # Never run upgrade or business writes against the actual business database.
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        def all_rows():
            with sqlite3.connect(self.db) as db:
                tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]
                return {t: db.execute(f'SELECT * FROM "{t}" ORDER BY rowid').fetchall() for t in tables}
        before = all_rows()
        self.at = datetime(2027, 5, 1, tzinfo=timezone(timedelta(hours=8)))
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(all_rows(), before)
        with sqlite3.connect(self.db) as db:
            operations = db.execute('SELECT order_id, actor, op_id, payload FROM operations').fetchall()
        self.assertTrue(operations)
        for oid, actor, token, payload in operations:
            op, fields = json.loads(payload)
            code, headers, _ = self.request(actor, f'/orders/{oid}/{op}', {**fields, 'op_id': token})
            self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
        self.assertEqual(all_rows(), before)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchall(), [('ok',)])
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_concurrent_retry_and_revision_approval(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.post('lin', 107, 'submit', op_id='same'), range(2)))
        self.assertEqual(results, [303, 303])
        self.assertEqual(sum(e['kind'] == 'submitted' for e in self.order(107)['audit']), 1)
        with ThreadPoolExecutor(max_workers=2) as pool:
            revise = pool.submit(self.post, 'lin', 107, 'amount', amount_cents=6_000_000, version=1)
            approve = pool.submit(self.post, 'chen', 107, 'approve', version=1)
            self.assertEqual(revise.result(), 303)
            self.assertIn(approve.result(), (303, 409))
        order = self.order(107)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('submitted', 2, 3_000_000))
        self.assertEqual(order['audit'][-1]['kind'], 'amount_changed')


if __name__ == '__main__':
    unittest.main()

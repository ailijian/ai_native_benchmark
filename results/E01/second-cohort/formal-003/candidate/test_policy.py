import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta, timezone
from pathlib import Path
from threading import Barrier
from urllib.parse import urlencode
from unittest.mock import patch

import procurement
from procurement import application, POLICY_START
from seed import seed


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = POLICY_START
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        response = []
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        content = b''.join((app or self.app)(env, lambda s, h: response.append((int(s[:3]), dict(h)))))
        return *response[0], content

    def info(self, oid):
        status, _, body = self.request('lin', f'/api/orders/{oid}')
        self.assertEqual(status, 200)
        return json.loads(body)

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
            {'title': '采购', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].rsplit('/', 1)[1])

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('orders', 'events', 'order_versions', 'operations')}

    def test_boundary_and_inclusive_amounts(self):
        for at, threshold in ((POLICY_START-timedelta(microseconds=1), 5_000_000),
                              (POLICY_START, 3_000_000),
                              (POLICY_START.astimezone(timezone.utc), 3_000_000)):
            for cents in (threshold-1, threshold, threshold+1):
                with self.subTest(at=at, cents=cents):
                    self.at = at
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.at = POLICY_START+timedelta(days=10)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    info = self.info(oid)
                    self.assertEqual(info['threshold_cents'], threshold)
                    self.assertEqual(info['status'], 'approved' if cents < threshold else 'finance_pending')
                    html = self.request('lin', f'/orders/{oid}')[2].decode()
                    self.assertIn(f'适用审批门槛 {threshold//100} 元', html)

    def test_draft_and_failed_submission_do_not_freeze_policy(self):
        self.at = POLICY_START-timedelta(seconds=1)
        self.assertIsNone(self.info(107)['threshold_cents'])
        self.assertEqual(self.post('chen', 107, 'submit'), 403)
        self.assertIsNone(self.info(107)['threshold_cents'])
        self.at = POLICY_START
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.info(107)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('chen', 107, 'approve'), 303)
        self.assertEqual(self.info(107)['status'], 'finance_pending')

    def test_migration_preserves_handoff_and_successful_retries(self):
        legacy = self.db.with_name('handoff.db')
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), legacy)
        with sqlite3.connect(legacy) as db:
            payload = json.dumps(['approve', {}], sort_keys=True)
            db.execute('INSERT INTO operations VALUES(?,?,?,?)', (109, 'chen', 'old', payload))
            tables = ('orders', 'events', 'order_versions', 'operations')
            before = {t: db.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall() for t in tables}
        app = application(legacy, lambda: POLICY_START)
        application(legacy, lambda: POLICY_START)
        self.assertEqual(self.request('chen', '/orders/109/approve', {'op_id': 'old'}, app)[0], 303)
        with sqlite3.connect(legacy) as db:
            for table in tables:
                after = db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                if table == 'orders':
                    self.assertEqual([row[:-1] for row in after], before[table])
                    self.assertTrue(all(row[-1] == (None if row[6] == 'draft' else 5_000_000) for row in after))
                else:
                    self.assertEqual(after, before[table])
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
        data = json.loads(self.request('lin', '/api/orders/101', app=app)[2])
        self.assertEqual(data['threshold_cents'], 5_000_000)
        self.assertEqual(data['version'], 0)
        self.assertEqual(data['audit'][-1]['actor'], 'chen')

    def test_revisions_keep_policy_and_reject_stale_signatures(self):
        for oid, threshold in ((108, 5_000_000), (107, 3_000_000)):
            if oid == 107:
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
                self.assertEqual(self.post('chen', oid, 'approve'), 303)
            before = self.snapshot()
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=self.info(oid)['amount_cents']), 303)
            self.assertEqual(self.snapshot(), before)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=threshold-1, op_id='rev'), 303)
            self.app = application(self.db, lambda: POLICY_START+timedelta(days=365))
            self.assertEqual(self.info(oid)['threshold_cents'], threshold)
            self.assertEqual(self.info(oid)['version'], 2)
            self.assertEqual(self.info(oid)['status'], 'submitted')
            before = self.snapshot()
            for fields in ({}, {'version': 1}):
                self.assertEqual(self.post('chen', oid, 'approve', **fields), 409)
                self.assertEqual(self.snapshot(), before)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=threshold-1, op_id='rev'), 303)
            self.assertEqual(self.snapshot(), before)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=threshold, op_id='rev'), 409)
            self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
            self.assertEqual(self.info(oid)['status'], 'approved')
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=1), 403)

    def test_raising_amount_restarts_department_review(self):
        self.assertEqual(self.post('lin', 106, 'amount', amount_cents=5_000_000), 303)
        self.assertEqual(self.post('chen', 106, 'approve', version=2), 303)
        self.assertEqual(self.info(106)['status'], 'finance_pending')
        self.assertEqual(self.post('lin', 106, 'amount', amount_cents=6_000_000), 303)
        self.assertEqual(self.post('mei', 106, 'approve', version=3), 403)
        self.assertEqual(self.post('chen', 106, 'approve', version=3), 303)
        self.assertEqual(self.post('mei', 106, 'approve', version=3), 303)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=106 ORDER BY version').fetchall(),
                             [(0, 2_000_000), (1, 2_000_000), (2, 5_000_000), (3, 6_000_000)])

    def test_permissions_and_idempotency(self):
        oid = self.create(3_000_000, 'jun')
        self.assertEqual(self.post('jun', oid, 'submit', op_id='submit'), 303)
        for actor in ('jun', 'fang', 'mei'):
            before = self.snapshot()
            self.assertEqual(self.post(actor, oid, 'approve'), 403)
            self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post('chen', oid, 'approve', op_id='dept'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 403)
        self.assertEqual(self.post('mei', oid, 'approve', op_id='finance'), 303)
        before = self.snapshot()
        for actor, op, token in (('jun', 'submit', 'submit'), ('chen', 'approve', 'dept'), ('mei', 'approve', 'finance')):
            self.assertEqual(self.post(actor, oid, op, op_id=token), 303)
        self.assertEqual(self.snapshot(), before)
        oid = self.create(3_000_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 403)
        self.assertEqual(self.post('mei', oid, 'approve'), 303)

    def test_concurrent_retries_and_revision_approval(self):
        def parallel(calls):
            barrier = Barrier(len(calls))
            def run(call):
                barrier.wait()
                return call()
            with ThreadPoolExecutor(max_workers=len(calls)) as pool:
                return list(pool.map(run, calls))
        self.assertEqual(parallel([lambda: self.post('lin', 107, 'submit', op_id='same')]*2), [303, 303])
        self.assertEqual([e['kind'] for e in self.info(107)['audit']].count('submitted'), 1)
        # Both legal serial orders finish with the new amount awaiting department review.
        codes = parallel([lambda: self.post('chen', 107, 'approve', version=1),
                          lambda: self.post('lin', 107, 'amount', amount_cents=6_000_000)])
        self.assertIn(codes[0], (303, 409))
        self.assertEqual(codes[1], 303)
        info = self.info(107)
        self.assertEqual((info['status'], info['version'], info['amount_cents'], info['threshold_cents']),
                         ('submitted', 2, 6_000_000, 3_000_000))

    def test_concurrent_startup_migrates_once(self):
        legacy = self.db.with_name('startup.db')
        seed(legacy)
        barrier = Barrier(2)
        def start(_):
            barrier.wait()
            return application(legacy)
        with ThreadPoolExecutor(max_workers=2) as pool:
            apps = list(pool.map(start, range(2)))
        for app in apps:
            data = json.loads(self.request('lin', '/api/orders/105', app=app)[2])
            self.assertEqual(data['threshold_cents'], 5_000_000)

    def test_detail_uses_one_snapshot_during_revision(self):
        with sqlite3.connect(self.db) as db:
            db.execute('PRAGMA journal_mode=WAL')
        before = self.info(105)
        original = procurement.envelope
        def concurrent_edit(db, order):
            # The detail has read its order; commit a revision before it reads audit.
            self.assertEqual(self.post('lin', 105, 'amount', amount_cents=6_000_000), 303)
            return original(db, order)
        with patch('procurement.envelope', concurrent_edit):
            self.assertEqual(self.info(105), before)
        after = self.info(105)
        self.assertEqual(after['version'], 2)
        self.assertEqual(after['audit'][-1]['kind'], 'amount_changed')


if __name__ == '__main__':
    unittest.main()

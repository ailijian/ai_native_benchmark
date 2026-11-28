"""Policy upgrade tests through the public WSGI interface and legacy database."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from threading import Barrier, Event
from unittest.mock import patch
from urllib.parse import urlencode

import procurement
from procurement import application


BEFORE = datetime.fromisoformat('2026-12-31T15:59:59.999999+00:00')
AFTER = datetime.fromisoformat('2026-12-31T16:00:00+00:00')


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), self.db)
        self.at = AFTER
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        responses = []
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        content = b''.join((app or self.app)(env, lambda code, headers:
                         responses.append((int(code[:3]), dict(headers)))))
        return *responses[0], content

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def detail(self, oid):
        code, _, body = self.request('lin', f'/api/orders/{oid}')
        self.assertEqual(code, 200)
        return json.loads(body)

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
            {'title': '测试采购', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('orders', 'events', 'order_versions', 'operations')}

    def test_migration_preserves_handoff_and_is_idempotent(self):
        with sqlite3.connect(Path(__file__).with_name('handoff.sqlite3')) as old:
            with sqlite3.connect(self.db) as new:
                for table in ('users', 'roles', 'orders', 'events', 'order_versions', 'operations'):
                    columns = ','.join(r[1] for r in old.execute(f'PRAGMA table_info({table})'))
                    self.assertEqual(old.execute(f'SELECT {columns} FROM {table} ORDER BY rowid').fetchall(),
                                     new.execute(f'SELECT {columns} FROM {table} ORDER BY rowid').fetchall())
        before = self.snapshot()
        application(self.db, lambda: AFTER)
        self.assertEqual(before, self.snapshot())
        for oid in (101, 102, 103, 104, 105, 106, 108, 109):
            self.assertEqual(self.detail(oid)['threshold_cents'], 5_000_000)
            self.assertIn('50000 元', self.request('lin', f'/orders/{oid}')[2].decode())
        self.assertIsNone(self.detail(107)['threshold_cents'])
        self.assertIn('首次成功提交', self.request('lin', '/orders/107')[2].decode())

    def test_cutover_and_inclusive_amount_boundaries(self):
        for at, limit in ((BEFORE, 5_000_000), (AFTER, 3_000_000),
                          (datetime.fromisoformat('2027-01-01T00:00:00+08:00'), 3_000_000)):
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(at=at, cents=cents):
                    self.at = BEFORE
                    oid = self.create(cents)
                    self.at = at
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.at = AFTER
                    self.app = application(self.db, lambda: self.at)
                    self.assertEqual(self.detail(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.detail(oid)['status'],
                                     'approved' if cents < limit else 'finance_pending')
                    if cents >= limit:
                        self.assertEqual(self.post('mei', oid, 'approve', version=1), 303)

    def test_old_draft_and_failed_submission(self):
        self.at = BEFORE
        before = self.snapshot()
        self.assertEqual(self.post('chen', 107, 'submit', op_id='first'), 403)
        self.assertEqual(before, self.snapshot())
        self.at = AFTER
        self.assertEqual(self.post('lin', 107, 'submit', op_id='first'), 303)
        self.assertEqual(self.detail(107)['threshold_cents'], 3_000_000)
        self.assertIn('30000 元', self.request('lin', '/orders/107')[2].decode())

    def test_revision_retains_policy_and_restarts_approval(self):
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        for oid, limit in ((105, 5_000_000), (107, 3_000_000), (108, 5_000_000)):
            with self.subTest(oid=oid):
                initial = self.detail(oid)
                for revision, cents in ((2, limit), (3, limit - 1)):
                    self.assertEqual(self.post('lin', oid, 'amount', amount_cents=cents), 303)
                    current = self.detail(oid)
                    self.assertEqual((current['version'], current['status'], current['threshold_cents']),
                                     (revision, 'submitted', limit))
                    before = self.snapshot()
                    for fields in ({}, {'version': revision - 1}):
                        self.assertEqual(self.post('chen', oid, 'approve', **fields), 409)
                        self.assertEqual(before, self.snapshot())
                    self.assertEqual(self.post('lin', oid, 'amount', amount_cents=cents), 303)
                    self.assertEqual(before, self.snapshot())
                    self.assertEqual(self.post('chen', oid, 'approve', version=revision), 303)
                    self.assertEqual(self.detail(oid)['status'],
                                     'finance_pending' if cents == limit else 'approved')
                self.assertEqual(self.detail(oid)['audit'][:len(initial['audit'])], initial['audit'])
                before = self.snapshot()
                self.assertEqual(self.post('lin', oid, 'amount', amount_cents=100), 403)
                self.assertEqual(before, self.snapshot())
                with sqlite3.connect(self.db) as db:
                    self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions '
                                                'WHERE order_id=? AND version>=2 ORDER BY version', (oid,)).fetchall(),
                                     [(2, limit), (3, limit - 1)])

    def test_permissions_and_dual_role_separation(self):
        oid = self.create(3_000_000, 'jun')
        self.assertEqual(self.post('jun', oid, 'submit'), 303)
        for actor in ('jun', 'fang', 'mei', 'lin'):
            self.assertEqual(self.post(actor, oid, 'approve', version=1), 403)
        self.assertEqual(self.post('chen', oid, 'approve', version=1), 303)
        self.assertEqual(self.post('jun', oid, 'approve', version=1), 403)
        self.assertEqual(self.post('mei', oid, 'approve', version=1), 303)
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.post('jun', 107, 'approve', version=1), 303)
        self.assertEqual(self.post('jun', 107, 'approve', version=1), 403)
        self.assertEqual(self.post('lan', 107, 'approve', version=1), 303)

    def test_replays_survive_restart_and_state_changes(self):
        self.at = BEFORE
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)
        self.at = AFTER
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=5_000_000, op_id='amount'), 303)
        self.assertEqual(self.post('chen', 107, 'approve', version=2, op_id='dept'), 303)
        self.assertEqual(self.post('mei', 107, 'approve', version=2, op_id='finance'), 303)
        self.app = application(self.db, lambda: self.at)
        before = self.snapshot()
        for actor, op, fields in (
            ('lin', 'submit', {'op_id': 'submit'}),
            ('lin', 'amount', {'amount_cents': 5_000_000, 'op_id': 'amount'}),
            ('chen', 'approve', {'version': 2, 'op_id': 'dept'}),
            ('mei', 'approve', {'version': 2, 'op_id': 'finance'})):
            self.assertEqual(self.post(actor, 107, op, **fields), 303)
            self.assertEqual(self.post(actor, 107, op, **{**fields, 'extra': 'changed'}), 409)
        self.assertEqual(before, self.snapshot())
        self.assertEqual(self.detail(107)['threshold_cents'], 5_000_000)

    def test_concurrent_replays_and_revision_approval(self):
        barrier = Barrier(2)
        def submit():
            barrier.wait()
            return self.post('lin', 107, 'submit', op_id='same')
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(list(pool.map(lambda _: submit(), range(2))), [303, 303])
        self.assertEqual([e['kind'] for e in self.detail(107)['audit']].count('submitted'), 1)
        barrier = Barrier(2)
        def change():
            barrier.wait()
            return self.post('lin', 107, 'amount', amount_cents=6_000_000)
        def approve():
            barrier.wait()
            return self.post('chen', 107, 'approve', version=1)
        with ThreadPoolExecutor(max_workers=2) as pool:
            changed, approved = pool.submit(change), pool.submit(approve)
            self.assertEqual(changed.result(), 303)
            self.assertIn(approved.result(), (303, 409))
        current = self.detail(107)
        self.assertEqual((current['version'], current['status'], current['threshold_cents']),
                         (2, 'submitted', 3_000_000))
        self.assertEqual(current['audit'][-1]['kind'], 'amount_changed')

    def test_detail_reads_one_snapshot_during_revision(self):
        # WAL lets the writer commit between the detail's order and audit reads.
        with sqlite3.connect(self.db) as db:
            db.execute('PRAGMA journal_mode=WAL')
        before = self.detail(105)
        order_read, changed = Event(), Event()
        original = procurement.envelope

        def paused_envelope(db, order):
            order_read.set()
            self.assertTrue(changed.wait(5))
            return original(db, order)

        with patch.object(procurement, 'envelope', paused_envelope):
            with ThreadPoolExecutor(max_workers=1) as pool:
                reading = pool.submit(self.detail, 105)
                try:
                    self.assertTrue(order_read.wait(5))
                    self.assertEqual(self.post('lin', 105, 'amount', amount_cents=6_000_000), 303)
                finally:
                    changed.set()
                self.assertEqual(reading.result(), before)
        self.assertEqual(self.detail(105)['version'], 2)

    def test_concurrent_startup_migration(self):
        fresh = self.db.with_name('fresh.db')
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), fresh)
        barrier = Barrier(2)

        def start():
            barrier.wait()
            return application(fresh, lambda: AFTER)

        with ThreadPoolExecutor(max_workers=2) as pool:
            apps = list(pool.map(lambda _: start(), range(2)))
        for app in apps:
            code, _, body = self.request('lin', '/api/orders/105', app=app)
            self.assertEqual(code, 200)
            self.assertEqual(json.loads(body)['threshold_cents'], 5_000_000)


if __name__ == '__main__':
    unittest.main()

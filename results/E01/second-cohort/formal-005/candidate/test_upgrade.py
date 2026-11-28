"""Exercise the upgrade through the real WSGI and SQLite boundaries."""
import io
import json
import shutil
import sqlite3
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from unittest.mock import patch

import procurement
from seed import seed

CUTOVER = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)


class UpgradeTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / 'upgrade.db'
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), self.db)
        self.at = CUTOVER
        self.app = procurement.application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        result = []
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)),
               'wsgi.input': io.BytesIO(body)}
        content = b''.join((app or self.app)(env, lambda s, h: result.append((int(s[:3]), dict(h)))))
        return *result[0], content

    def get(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
            {'title': '测试申请', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {t: db.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall()
                    for t in ('orders', 'order_versions', 'events', 'operations', 'order_policies')}

    def test_handoff_migration_preserves_every_legacy_row_and_restarts(self):
        with sqlite3.connect(Path(__file__).with_name('handoff.sqlite3')) as old:
            before = {t: old.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall()
                      for t in ('orders', 'order_versions', 'events', 'operations')}
        for _ in range(2):
            self.app = procurement.application(self.db, lambda: self.at)
            after = self.snapshot()
            for table, rows in before.items():
                self.assertEqual(rows, after[table])
        for oid in (101, 102, 103, 104, 105, 106, 108, 109):
            self.assertEqual(self.get(oid)['threshold_cents'], 5_000_000)
        self.assertIsNone(self.get(107)['threshold_cents'])
        self.assertIn('50000 元', self.request('lin', '/orders/101')[2].decode())
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.get(105)['status'], 'approved')
        self.assertEqual(self.post('mei', 104, 'approve'), 303)

    def test_cutover_amount_boundaries_and_draft_submission(self):
        for at, limit in ((CUTOVER-timedelta(microseconds=1), 5_000_000),
                          (CUTOVER, 3_000_000),
                          (CUTOVER.astimezone(procurement.SHANGHAI), 3_000_000)):
            for cents in (limit-1, limit, limit+1):
                with self.subTest(at=at, cents=cents):
                    self.at = at
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.get(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.get(oid)['status'],
                                     'approved' if cents < limit else 'finance_pending')
                    if cents >= limit:
                        self.assertEqual(self.post('mei', oid, 'approve'), 303)
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.get(107)['threshold_cents'], 3_000_000)
        self.assertIn('30000 元', self.request('lin', '/orders/107')[2].decode())

    def test_revisions_keep_policy_and_reject_stale_legacy_approval(self):
        for oid, threshold in ((106, 5_000_000), (107, 3_000_000)):
            if oid == 107:
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=threshold), 303)
            self.app = procurement.application(self.db, lambda: self.at)
            self.assertEqual(self.get(oid)['threshold_cents'], threshold)
            before = self.snapshot()
            for fields in ({}, {'version': 1}):
                self.assertEqual(self.post('chen', oid, 'approve', **fields), 409)
                self.assertEqual(self.snapshot(), before)
            self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
            self.assertEqual(self.get(oid)['status'], 'finance_pending')
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=threshold-1, version=2), 303)
            self.assertEqual(self.get(oid)['status'], 'submitted')
            self.assertEqual(self.post('mei', oid, 'approve', version=3), 403)
            self.assertEqual(self.post('chen', oid, 'approve', version=3), 303)
            self.assertEqual(self.get(oid)['status'], 'approved')
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=1), 403)

    def test_cross_year_submit_replay_and_noop(self):
        self.at = CUTOVER-timedelta(seconds=1)
        oid = self.create(4_000_000)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
        self.at = CUTOVER
        before = self.snapshot()
        self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='submit', version=0), 409)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=4_000_000), 303)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post('chen', oid, 'approve', op_id='sign'), 303)
        before = self.snapshot()
        self.assertEqual(self.post('chen', oid, 'approve', op_id='sign'), 303)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.get(oid)['threshold_cents'], 5_000_000)

    def test_permissions_and_invalid_amounts(self):
        oid = self.create(3_000_000, 'jun')
        self.assertEqual(self.post('lin', oid, 'submit'), 403)
        self.assertEqual(self.post('jun', oid, 'submit'), 303)
        for actor in ('jun', 'fang', 'mei', 'lin'):
            before = self.snapshot()
            self.assertEqual(self.post(actor, oid, 'approve'), 403)
            self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 403)
        self.assertEqual(self.post('mei', oid, 'approve'), 303)
        oid = self.create(3_000_000)
        self.post('lin', oid, 'submit')
        self.assertEqual(self.post('jun', oid, 'approve'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 403)
        for value in ('0', '-1', '1.2', '1000000000001', ''):
            before = self.snapshot()
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=value), 400)
            self.assertEqual(self.snapshot(), before)

    def test_concurrent_replay_and_revision_vs_signature(self):
        oid = self.create(3_000_000)
        barrier = threading.Barrier(2)
        def submit():
            barrier.wait()
            return self.post('lin', oid, 'submit', op_id='same')
        with ThreadPoolExecutor(2) as pool:
            futures = [pool.submit(submit) for _ in range(2)]
            self.assertEqual([f.result() for f in futures], [303, 303])
        self.assertEqual([e['kind'] for e in self.get(oid)['audit']], ['created', 'submitted'])
        barrier = threading.Barrier(2)
        def action(actor, op, **fields):
            barrier.wait()
            return self.post(actor, oid, op, **fields)
        with ThreadPoolExecutor(2) as pool:
            approve = pool.submit(action, 'chen', 'approve', version=1)
            revise = pool.submit(action, 'lin', 'amount', amount_cents=4_000_000, version=1, op_id='edit')
            self.assertIn(approve.result(), (303, 409))
            self.assertEqual(revise.result(), 303)
        detail = self.get(oid)
        self.assertEqual((detail['version'], detail['status']), (2, 'submitted'))
        before = self.snapshot()
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=4_000_000, version=1, op_id='edit'), 303)
        self.assertEqual(self.snapshot(), before)

    def test_detail_uses_one_read_snapshot(self):
        # WAL permits a writer between reading the order and reading its audit.
        with sqlite3.connect(self.db) as db:
            db.execute('PRAGMA journal_mode=WAL')
        original = procurement.envelope
        def interleave(db, order):
            self.assertEqual(self.post('lin', 106, 'amount', amount_cents=4_000_000), 303)
            return original(db, order)
        with patch.object(procurement, 'envelope', interleave):
            detail = self.get(106)
        self.assertEqual(detail['version'], 1)
        self.assertEqual(detail['amount_cents'], 2_000_000)
        self.assertEqual(detail['audit'][-1]['kind'], 'submitted')
        self.assertEqual(self.get(106)['version'], 2)

    def test_fresh_legacy_seed_also_supported(self):
        other = self.db.with_name('seed.db')
        seed(other)
        app = procurement.application(other, lambda: self.at)
        self.assertEqual(self.request('lin', '/api/orders/101', app=app)[0], 200)

    def test_legacy_successful_operation_survives_migration(self):
        other = self.db.with_name('legacy.db')
        seed(other)
        with sqlite3.connect(other) as db:
            db.execute('INSERT INTO operations VALUES(?,?,?,?)',
                       (105, 'lin', 'old-submit', json.dumps(['submit', {}], sort_keys=True)))
        app = procurement.application(other, lambda: self.at)
        self.assertEqual(self.request('lin', '/orders/105/submit', {'op_id': 'old-submit'}, app)[0], 303)
        self.assertEqual(self.request('lin', '/orders/105/submit',
                                      {'op_id': 'old-submit', 'version': 1}, app)[0], 409)

    def test_submission_failure_rolls_back_policy_and_all_business_writes(self):
        with sqlite3.connect(self.db) as db:
            db.execute("""CREATE TRIGGER fail_submit BEFORE INSERT ON events
                          WHEN NEW.kind='submitted' BEGIN
                          SELECT RAISE(ABORT, 'injected failure'); END""")
        before = self.snapshot()
        with self.assertRaises(sqlite3.IntegrityError):
            self.post('lin', 107, 'submit', op_id='retry')
        self.assertEqual(self.snapshot(), before)
        with sqlite3.connect(self.db) as db:
            db.execute('DROP TRIGGER fail_submit')
        self.assertEqual(self.post('lin', 107, 'submit', op_id='retry'), 303)

    def test_concurrent_migration_is_idempotent(self):
        other = self.db.with_name('concurrent.db')
        seed(other)
        barrier = threading.Barrier(2)
        def start():
            barrier.wait()
            return procurement.application(other, lambda: self.at)
        with ThreadPoolExecutor(2) as pool:
            futures = [pool.submit(start) for _ in range(2)]
            for future in futures:
                self.assertEqual(self.request('lin', '/api/orders/101', app=future.result())[0], 200)
        with sqlite3.connect(other) as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM order_policies').fetchone()[0], 8)


if __name__ == '__main__':
    unittest.main()

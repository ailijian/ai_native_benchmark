import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode
from unittest.mock import patch

import procurement


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'handoff.db'
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), self.db)
        self.at = datetime.fromisoformat('2027-01-01T00:00:00+08:00')
        self.app = procurement.application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        result = []
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        content = b''.join((app or self.app)(env, lambda code, headers: result.append((int(code[:3]), dict(headers)))))
        return *result[0], content

    def get(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents):
        code, headers, _ = self.request('lin', '/orders', {
            'title': '采购', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].rsplit('/', 1)[1])

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('events', 'order_versions', 'operations')}

    def test_migration_preserves_handoff_and_restarts(self):
        with sqlite3.connect(Path(__file__).with_name('handoff.sqlite3')) as db:
            original = {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                        for table in ('events', 'order_versions', 'operations')}
            orders = db.execute('SELECT * FROM orders ORDER BY id').fetchall()
        for _ in range(2):
            self.app = procurement.application(self.db, lambda: self.at)
            self.assertEqual(self.snapshot(), original)
            with sqlite3.connect(self.db) as db:
                self.assertEqual([r[:-1] for r in db.execute('SELECT * FROM orders ORDER BY id')], orders)
            for row in orders:
                self.assertEqual(self.get(row[0])['threshold_cents'], None if row[6] == 'draft' else 5_000_000)
        self.assertIn('50000 元', self.request('lin', '/orders/101')[2].decode())

    def test_time_boundary_and_inclusive_amounts(self):
        for timestamp, threshold in [('2026-12-31T15:59:59.999999+00:00', 5_000_000),
                                     ('2026-12-31T16:00:00+00:00', 3_000_000)]:
            for cents in (threshold - 1, threshold, threshold + 1):
                self.at = datetime.fromisoformat(timestamp)
                oid = self.create(cents)
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
                self.at = datetime.fromisoformat('2028-01-01T00:00:00+08:00')
                self.assertEqual(self.post('chen', oid, 'approve'), 303)
                order = self.get(oid)
                self.assertEqual(order['threshold_cents'], threshold)
                self.assertEqual(order['status'], 'approved' if cents < threshold else 'finance_pending')
                if cents >= threshold:
                    self.assertEqual(self.post('mei', oid, 'approve'), 303)

    def test_old_draft_new_policy_and_fixed_after_revision(self):
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)
        self.assertEqual(self.get(107)['threshold_cents'], 3_000_000)
        self.assertIn('30000 元', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('chen', 107, 'approve', version=1), 303)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=2_999_999), 303)
        self.app = procurement.application(self.db, lambda: self.at)
        self.assertEqual(self.get(107)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('chen', 107, 'approve', version=2), 303)
        self.assertEqual(self.get(107)['status'], 'approved')
        self.assertEqual(self.post('lin', 106, 'amount', amount_cents=4_000_000), 303)
        self.assertEqual(self.post('chen', 106, 'approve', version=2), 303)
        self.assertEqual(self.get(106)['status'], 'approved')
        self.assertEqual(self.get(106)['threshold_cents'], 5_000_000)

    def test_permissions_versions_noops_and_retries(self):
        self.assertEqual(self.post('lin', 107, 'submit', op_id='s'), 303)
        for actor in ('lin', 'fang', 'mei'):
            self.assertEqual(self.post(actor, 107, 'approve', version=1), 403)
        self.assertEqual(self.post('jun', 107, 'approve', version=1, op_id='a'), 303)
        self.assertEqual(self.post('jun', 107, 'approve', version=1), 403)
        before = self.snapshot()
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=4_000_000), 303)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=5_000_000, op_id='m'), 303)
        before = self.snapshot()
        for fields in ({}, {'version': 1}):
            self.assertEqual(self.post('chen', 107, 'approve', **fields), 409)
        for actor, op, fields in [('lin', 'submit', {'op_id': 's'}),
                                  ('jun', 'approve', {'version': 1, 'op_id': 'a'}),
                                  ('lin', 'amount', {'amount_cents': 5_000_000, 'op_id': 'm'})]:
            self.assertEqual(self.post(actor, 107, op, **fields), 303)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=1, op_id='m'), 409)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post('chen', 107, 'approve', version=2), 303)
        self.assertEqual(self.post('mei', 107, 'approve', version=2), 303)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=1), 403)

    def test_failed_submission_does_not_freeze_policy(self):
        self.at = datetime.fromisoformat('2026-12-31T23:59:59+08:00')
        self.assertEqual(self.post('chen', 107, 'submit'), 403)
        self.assertIsNone(self.get(107)['threshold_cents'])
        self.at = datetime.fromisoformat('2027-01-01T00:00:00+08:00')
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.get(107)['threshold_cents'], 3_000_000)

    def test_concurrent_submission_retry_and_revision(self):
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: self.post('lin', 107, 'submit', op_id='s'), range(4)))
        self.assertEqual(results, [303] * 4)
        self.assertEqual(sum(e['kind'] == 'submitted' for e in self.get(107)['audit']), 1)
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda cents: self.post('lin', 107, 'amount', version=1, amount_cents=cents),
                                    (3_500_000, 4_500_000)))
        self.assertEqual(sorted(results), [303, 409])
        self.assertEqual(self.get(107)['version'], 2)

    def test_detail_read_uses_one_snapshot(self):
        # WAL allows a writer to commit between the detail's order and audit reads.
        with sqlite3.connect(self.db) as db:
            db.execute('PRAGMA journal_mode=WAL')
        original = procurement.envelope
        def interleave(db, order):
            self.assertEqual(self.post('lin', 106, 'amount', amount_cents=4_000_000), 303)
            return original(db, order)
        with patch.object(procurement, 'envelope', interleave):
            order = self.get(106)
        self.assertEqual(order['version'], 1)
        self.assertFalse(any(e['kind'] == 'amount_changed' for e in order['audit']))
        self.assertEqual(self.get(106)['version'], 2)


if __name__ == '__main__':
    unittest.main()

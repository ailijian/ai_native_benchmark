"""Upgrade coverage against the delivered old-format database."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime
from pathlib import Path
from threading import Barrier
from urllib.parse import urlencode

from procurement import application


class UpgradeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), self.db)
        self.at = datetime.fromisoformat('2027-01-01T00:00:00+08:00')
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        result = []
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        content = b''.join((app or self.app)(env, lambda s, h: result.append((int(s[:3]), dict(h)))))
        return *result[0], content

    def detail(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
                                       dict(title='新采购', supplier='供货商', amount_cents=cents))
        self.assertEqual(code, 303)
        return int(headers['Location'].rsplit('/', 1)[1])

    def snapshot(self):
        with closing(sqlite3.connect(self.db)) as db:
            return {t: db.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall()
                    for t in ('orders', 'events', 'order_versions', 'operations')}

    def test_migration_preserves_handoff_and_restarts(self):
        with closing(sqlite3.connect(Path(__file__).with_name('handoff.sqlite3'))) as old:
            before = {t: old.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall()
                      for t in ('orders', 'events', 'order_versions', 'operations')}
        after = self.snapshot()
        self.assertEqual([r[:-1] for r in after['orders']], before['orders'])
        for table in ('events', 'order_versions', 'operations'):
            self.assertEqual(after[table], before[table])
        for row in after['orders']:
            self.assertEqual(row[-1], None if row[6] == 'draft' else 5_000_000)
        application(self.db)
        self.assertEqual(self.snapshot(), after)
        self.assertEqual(self.detail(101)['version'], 0)
        self.assertIn('50000 元', self.request('lin', '/orders/101')[2].decode())

    def test_submission_boundary_and_inclusive_amounts(self):
        for instant, limit in [('2026-12-31T15:59:59.999999+00:00', 5_000_000),
                               ('2026-12-31T16:00:00+00:00', 3_000_000),
                               ('2027-01-01T01:00:00+09:00', 3_000_000)]:
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(instant=instant, cents=cents):
                    oid = self.create(cents)
                    self.at = datetime.fromisoformat(instant)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.detail(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.detail(oid)['status'],
                                     'approved' if cents < limit else 'finance_pending')
                    if cents >= limit:
                        self.assertEqual(self.post('mei', oid, 'approve'), 303)

    def test_old_draft_and_cross_year_revision(self):
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.detail(107)['threshold_cents'], 3_000_000)
        self.assertIn('30000 元', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('chen', 107, 'approve'), 303)
        self.assertEqual(self.detail(107)['status'], 'finance_pending')
        for oid, limit in ((105, 5_000_000), (107, 3_000_000)):
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=limit), 303)
            saved = self.snapshot()
            for version in (None, 1):
                fields = {} if version is None else {'version': version}
                self.assertEqual(self.post('chen', oid, 'approve', **fields), 409)
                self.assertEqual(self.snapshot(), saved)
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.detail(oid)['threshold_cents'], limit)
            self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
            self.assertEqual(self.detail(oid)['status'], 'finance_pending')
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=limit - 1), 303)
            self.assertEqual(self.post('chen', oid, 'approve', version=3), 303)
            self.assertEqual(self.detail(oid)['status'], 'approved')

    def test_new_submission_keeps_policy_across_year_and_restart(self):
        self.at = datetime.fromisoformat('2026-12-31T23:59:59+08:00')
        oid = self.create(4_000_000)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='year-end'), 303)
        self.at = datetime.fromisoformat('2027-01-01T00:00:00+08:00')
        self.app = application(self.db, lambda: self.at)
        saved = self.snapshot()
        self.assertEqual(self.post('lin', oid, 'submit', op_id='year-end'), 303)
        self.assertEqual(self.snapshot(), saved)
        self.assertEqual(self.detail(oid)['threshold_cents'], 5_000_000)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.detail(oid)['status'], 'approved')

    def test_permissions_noop_invalid_and_completed(self):
        for actor in ('lin', 'fang', 'mei'):
            saved = self.snapshot()
            self.assertEqual(self.post(actor, 103, 'approve'), 403)
            self.assertEqual(self.snapshot(), saved)
        self.assertEqual(self.post('jun', 103, 'approve'), 303)
        self.assertEqual(self.post('jun', 103, 'approve'), 403)
        self.assertEqual(self.post('mei', 103, 'approve'), 303)
        self.assertEqual(self.post('lin', 103, 'amount', amount_cents=1), 403)
        saved = self.snapshot()
        self.assertEqual(self.post('lin', 108, 'amount', amount_cents=7_000_000), 303)
        for value in ('0', '-1', '3.0', '1000000000001'):
            self.assertEqual(self.post('lin', 108, 'amount', amount_cents=value), 400)
        self.assertEqual(self.snapshot(), saved)
        oid = self.create(5_000_000, 'jun')
        self.assertEqual(self.post('jun', oid, 'submit'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 403)

    def test_existing_operation_replay_and_new_retries(self):
        # Exact legacy payload must remain replayable even for a completed order.
        payload = json.dumps(['approve', {}], sort_keys=True)
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute('INSERT INTO operations VALUES(?,?,?,?)', (101, 'chen', 'legacy', payload))
        self.app = application(self.db, lambda: self.at)
        saved = self.snapshot()
        self.assertEqual(self.post('chen', 101, 'approve', op_id='legacy'), 303)
        self.assertEqual(self.snapshot(), saved)
        self.assertEqual(self.post('chen', 101, 'approve', op_id='legacy', version=1), 409)
        for actor, op, fields in [('lin', 'submit', {}),
                                  ('lin', 'amount', {'amount_cents': 3_000_000}),
                                  ('chen', 'approve', {'version': 2})]:
            self.assertEqual(self.post(actor, 107, op, op_id=op, **fields), 303)
            saved = self.snapshot()
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.post(actor, 107, op, op_id=op, **fields), 303)
            self.assertEqual(self.snapshot(), saved)
            self.assertEqual(self.post(actor, 107, 'amount', op_id=op, amount_cents=123), 409)

    def test_concurrent_submission_and_revision_approval(self):
        barrier = Barrier(2)
        def submit():
            barrier.wait()
            return self.post('lin', 107, 'submit', op_id='same')
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(lambda _: submit(), range(2)))
        self.assertEqual(results, [303, 303])
        self.assertEqual([e['kind'] for e in self.detail(107)['audit']].count('submitted'), 1)
        barrier = Barrier(2)
        def race(op):
            barrier.wait()
            return (self.post('lin', 107, 'amount', amount_cents=6_000_000) if op == 'amount'
                    else self.post('chen', 107, 'approve', version=1))
        with ThreadPoolExecutor(2) as pool:
            changed, approved = list(pool.map(race, ['amount', 'approve']))
        self.assertEqual(changed, 303)
        self.assertIn(approved, (303, 409))
        record = self.detail(107)
        self.assertEqual((record['status'], record['version'], record['amount_cents']),
                         ('submitted', 2, 6_000_000))
        self.assertEqual(record['audit'][-1]['kind'], 'amount_changed')


if __name__ == '__main__':
    unittest.main()

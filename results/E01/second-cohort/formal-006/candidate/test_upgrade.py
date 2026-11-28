"""Policy, migration and compatibility checks through the public WSGI API."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Barrier
from urllib.parse import urlencode

from procurement import application, POLICY_START
from seed import seed


class UpgradeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = POLICY_START
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join((app or self.app)(env, lambda s, h: response.append((int(s[:3]), dict(h)))))
        return *response[0], result

    def detail(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **data):
        return self.request(actor, f'/orders/{oid}/{op}', data)[0]

    def create(self, cents, actor='lin'):
        status, headers, _ = self.request(actor, '/orders',
            {'title': '设备', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(status, 303)
        return int(headers['Location'].split('/')[-1])

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {t: db.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall()
                    for t in ('orders', 'order_versions', 'events', 'operations')}

    def test_exact_boundary_and_amount_boundaries(self):
        for instant, limit in [(POLICY_START - timedelta(microseconds=1), 5000000),
                               (POLICY_START.astimezone(timezone.utc), 3000000),
                               (POLICY_START + timedelta(days=1), 3000000)]:
            for cents in (limit-1, limit, limit+1):
                with self.subTest(instant=instant, cents=cents):
                    self.at = instant
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.detail(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.detail(oid)['status'],
                                     'approved' if cents < limit else 'finance_pending')

    def test_old_draft_and_failed_submit_do_not_freeze_policy(self):
        self.at = POLICY_START - timedelta(seconds=1)
        self.assertEqual(self.post('chen', 107, 'submit'), 403)
        self.assertIsNone(self.detail(107)['threshold_cents'])
        self.at = POLICY_START
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)
        self.assertEqual(self.detail(107)['threshold_cents'], 3000000)
        self.assertIn('30000 元', self.request('lin', '/orders/107')[2].decode())

    def test_cross_year_restart_and_revisions_keep_policy(self):
        self.at = POLICY_START - timedelta(seconds=1)
        oid = self.create(4000000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.at = POLICY_START + timedelta(days=2)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=5000000), 303)
        self.assertEqual(self.detail(oid)['threshold_cents'], 5000000)
        self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        self.assertEqual(self.detail(oid)['status'], 'finance_pending')
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=4000000), 303)
        self.assertEqual(self.post('chen', oid, 'approve', version=3), 303)
        self.assertEqual(self.detail(oid)['status'], 'approved')
        self.assertIn('50000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_permissions_stale_forms_and_noop(self):
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        for actor in ('lin', 'fang', 'mei'):
            self.assertEqual(self.post(actor, 107, 'approve', version=1), 403)
        self.assertEqual(self.post('jun', 107, 'approve', version=1), 303)
        self.assertEqual(self.post('jun', 107, 'approve', version=1), 403)
        before = self.snapshot()
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=4000000), 303)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=3000000), 303)
        before = self.snapshot()
        for fields in ({}, {'version': 1}):
            self.assertEqual(self.post('chen', 107, 'approve', **fields), 409)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post('chen', 107, 'approve', version=2), 303)
        self.assertEqual(self.post('mei', 107, 'approve', version=2), 303)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=1), 403)
        self.assertEqual(self.detail(107)['threshold_cents'], 3000000)
        oid = self.create(3000000, 'jun')
        self.assertEqual(self.post('jun', oid, 'submit'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 403)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 403)

    def test_retries_survive_restart_and_changed_state(self):
        operations = [('lin', 'submit', {'op_id': 's'}),
                      ('lin', 'amount', {'op_id': 'm', 'amount_cents': 5000000}),
                      ('chen', 'approve', {'op_id': 'a', 'version': 2}),
                      ('mei', 'approve', {'op_id': 'a', 'version': 2})]
        for actor, op, fields in operations:
            self.assertEqual(self.post(actor, 107, op, **fields), 303)
        self.app = application(self.db, lambda: self.at)
        before = self.snapshot()
        for actor, op, fields in operations:
            self.assertEqual(self.post(actor, 107, op, **fields), 303)
        self.assertEqual(self.post('lin', 107, 'amount', op_id='m', amount_cents=1), 409)
        self.assertEqual(self.snapshot(), before)

    def test_handoff_migration_preserves_all_facts_and_legacy_retry(self):
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), self.db)
        with sqlite3.connect(self.db) as db:
            payload = json.dumps(['submit', {}], sort_keys=True)
            db.execute('INSERT INTO operations VALUES(105,?,?,?)', ('lin', 'legacy', payload))
        before = self.snapshot()
        with ThreadPoolExecutor(max_workers=2) as pool:
            list(pool.map(lambda _: application(self.db), range(2)))
        self.app = application(self.db, lambda: self.at)
        after = self.snapshot()
        self.assertEqual([r[:-1] for r in after['orders']], before['orders'])
        for table in ('events', 'order_versions', 'operations'):
            self.assertEqual(after[table], before[table])
        for row in before['orders']:
            self.assertEqual(self.detail(row[0])['threshold_cents'],
                             None if row[6] == 'draft' else 5000000)
        self.assertEqual(self.post('lin', 105, 'submit', op_id='legacy'), 303)
        self.assertEqual(self.snapshot(), after)
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.detail(105)['status'], 'approved')
        self.assertEqual(self.post('mei', 108, 'approve'), 303)

    def test_concurrent_retry_and_revision_approval_are_serial(self):
        self.post('lin', 107, 'submit')
        barrier = Barrier(2)
        def change(_):
            barrier.wait()
            return self.post('lin', 107, 'amount', amount_cents=6000000, op_id='same')
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(list(pool.map(change, range(2))), [303, 303])
        self.assertEqual(self.detail(107)['version'], 2)
        self.assertEqual(sum(e['kind']=='amount_changed' for e in self.detail(107)['audit']), 1)
        barrier = Barrier(2)
        def race(which):
            barrier.wait()
            if which:
                return self.post('lin', 107, 'amount', amount_cents=2000000)
            return self.post('chen', 107, 'approve', version=2)
        with ThreadPoolExecutor(max_workers=2) as pool:
            approval, change = list(pool.map(race, [0, 1]))
        self.assertIn(approval, (303, 409))
        self.assertEqual(change, 303)
        order = self.detail(107)
        self.assertEqual((order['status'], order['version'], order['amount_cents']),
                         ('submitted', 3, 2000000))
        self.assertEqual(order['audit'][-1]['kind'], 'amount_changed')


if __name__ == '__main__':
    unittest.main()

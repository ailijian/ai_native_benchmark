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

from procurement import application
from seed import seed


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = datetime.fromisoformat('2027-01-01T00:00:00+08:00')
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        body = b''.join((app or self.app)(env, lambda s, h: response.append((int(s[:3]), dict(h)))))
        return response[0][0], response[0][1], body

    def get(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents):
        code, headers, _ = self.request('lin', '/orders',
                                       dict(title='设备', supplier='供货商', amount_cents=cents))
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def test_exact_boundary_and_timezone(self):
        for instant, threshold in [('2026-12-31T23:59:59.999999+08:00', 5000000),
                                   ('2026-12-31T16:00:00+00:00', 3000000),
                                   ('2027-01-01T00:00:01+08:00', 3000000)]:
            for cents in (2999999, 3000000, 4999999, 5000000):
                with self.subTest(instant=instant, cents=cents):
                    self.at = datetime.fromisoformat(instant)
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.get(oid)['threshold_cents'], threshold)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.get(oid)['status'],
                                     'finance_pending' if cents >= threshold else 'approved')

    def test_old_draft_new_policy_and_restart(self):
        self.assertIsNone(self.get(107)['threshold_cents'])
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.get(107)['threshold_cents'], 3000000)
        self.assertIn('30000 元', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('chen', 107, 'approve', version=1), 303)
        self.assertEqual(self.post('mei', 107, 'approve', version=1), 303)
        self.assertEqual(self.get(107)['status'], 'approved')
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)

    def test_revision_keeps_policy_and_invalidates_signatures(self):
        for oid, threshold in [(105, 5000000), (107, 3000000)]:
            if oid == 107:
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=6000000), 303)
            self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=4000000), 303)
            snapshot = self.get(oid)
            self.assertEqual(snapshot['threshold_cents'], threshold)
            self.assertEqual(snapshot['version'], 3)
            for fields in ({}, {'version': 1}, {'version': 2}):
                self.assertEqual(self.post('chen', oid, 'approve', **fields), 409)
                self.assertEqual(self.get(oid), snapshot)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=4000000), 303)
            self.assertEqual(self.get(oid), snapshot)
            self.assertEqual(self.post('chen', oid, 'approve', version=3), 303)
            self.assertEqual(self.get(oid)['status'], 'approved' if oid == 105 else 'finance_pending')
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT amount_cents FROM order_versions WHERE order_id=107 ORDER BY version').fetchall(),
                             [(4000000,), (4000000,), (6000000,), (4000000,)])

    def test_permissions_and_receipts(self):
        self.post('lin', 107, 'submit')
        for actor in ('lin', 'fang', 'mei'):
            self.assertEqual(self.post(actor, 107, 'approve'), 403)
        self.assertEqual(self.post('jun', 107, 'approve', op_id='a'), 303)
        before = self.get(107)
        self.assertEqual(self.post('jun', 107, 'approve', op_id='a'), 303)
        self.assertEqual(self.post('jun', 107, 'approve', op_id='a', version=1), 409)
        self.assertEqual(self.post('jun', 107, 'approve'), 403)
        self.assertEqual(self.get(107), before)
        self.assertEqual(self.post('mei', 107, 'approve'), 303)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=10), 403)
        for cents in ('0', '-1', '3.00', 'abc'):
            self.assertEqual(self.post('lin', 105, 'amount', amount_cents=cents), 400)

    def test_concurrent_retries_and_stale_approval(self):
        with ThreadPoolExecutor(max_workers=4) as pool:
            codes = list(pool.map(lambda _: self.post('lin', 107, 'submit', op_id='same'), range(4)))
        self.assertEqual(codes, [303] * 4)
        self.assertEqual([e['kind'] for e in self.get(107)['audit']].count('submitted'), 1)
        with ThreadPoolExecutor(max_workers=2) as pool:
            approval = pool.submit(self.post, 'chen', 107, 'approve', version=1)
            change = pool.submit(self.post, 'lin', 107, 'amount', amount_cents=6000000)
            self.assertIn(approval.result(), (303, 409))
            self.assertEqual(change.result(), 303)
        order = self.get(107)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('submitted', 2, 3000000))

    def test_handoff_migration_preserves_facts_and_old_receipts(self):
        target = self.db.with_name('handoff.db')
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), target)
        payload = json.dumps(['approve', {}], sort_keys=True)
        with sqlite3.connect(target) as db:
            db.execute('INSERT INTO operations VALUES(?,?,?,?)', (109, 'chen', 'legacy', payload))
            tables = ('orders', 'events', 'order_versions', 'operations')
            before = {t: db.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall() for t in tables}
        for _ in range(2):
            app = application(target, lambda: self.at)
        with sqlite3.connect(target) as db:
            for table in tables:
                after = db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                if table == 'orders':
                    self.assertEqual([r[:-1] for r in after], before[table])
                    self.assertTrue(all(r[-1] == (None if r[6] == 'draft' else 5000000) for r in after))
                else:
                    self.assertEqual(after, before[table])
        self.assertEqual(self.request('chen', '/orders/109/approve', {'op_id': 'legacy'}, app)[0], 303)
        detail = json.loads(self.request('lin', '/api/orders/101', app=app)[2])
        self.assertEqual(detail['threshold_cents'], 5000000)
        self.assertEqual(detail['version'], 0)
        self.assertEqual(detail['audit'][-1]['actor'], 'chen')
        self.assertIn('50000 元', self.request('lin', '/orders/101', app=app)[2].decode())


if __name__ == '__main__':
    unittest.main()

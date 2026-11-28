"""Policy upgrade regression tests against legacy schemas and WSGI requests."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timezone
import io
import json
from pathlib import Path
import shutil
import sqlite3
import tempfile
import threading
import unittest
from urllib.parse import urlencode

from procurement import application
from seed import seed


BEFORE = datetime(2026, 12, 31, 15, 59, 59, 999999, tzinfo=timezone.utc)
AFTER = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = AFTER
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        route, _, query = path.partition('?')
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': route, 'QUERY_STRING': query, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        content = b''.join((app or self.app)(env, lambda code, headers:
                          response.append((int(code[:3]), dict(headers)))))
        return *response[0], content

    def detail(self, oid):
        code, _, body = self.request('lin', f'/api/orders/{oid}')
        self.assertEqual(code, 200)
        return json.loads(body)

    def post(self, actor, oid, op, data=None, code=303):
        result = self.request(actor, f'/orders/{oid}/{op}', data or {})
        self.assertEqual(result[0], code)
        if code == 303:
            self.assertEqual(result[1]['Location'], f'/orders/{oid}')
        return result

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
            {'title': '新采购', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def snapshot(self):
        with closing(sqlite3.connect(self.db)) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('orders', 'order_versions', 'events', 'operations')}

    def test_exact_boundary_and_threshold_equality(self):
        for at, threshold in ((BEFORE, 5_000_000), (AFTER, 3_000_000)):
            for cents in (threshold - 1, threshold, threshold + 1):
                with self.subTest(at=at, cents=cents):
                    self.at = at
                    oid = self.create(cents)
                    self.post('lin', oid, 'submit')
                    self.assertEqual(self.detail(oid)['threshold_cents'], threshold)
                    self.post('chen', oid, 'approve')  # Existing client, no version.
                    expected = 'approved' if cents < threshold else 'finance_pending'
                    self.assertEqual(self.detail(oid)['status'], expected)
                    if expected == 'finance_pending':
                        self.post('mei', oid, 'approve', {'version': 1})
                        self.assertEqual(self.detail(oid)['status'], 'approved')

    def test_old_draft_first_submission_and_restart(self):
        self.assertIsNone(self.detail(107)['threshold_cents'])
        self.assertIn('首次提交', self.request('lin', '/orders/107')[2].decode())
        self.post('yan', 107, 'submit', code=403)
        self.assertIsNone(self.detail(107)['threshold_cents'])
        self.post('lin', 107, 'submit')
        self.app = application(self.db, lambda: BEFORE)
        self.assertEqual(self.detail(107)['threshold_cents'], 3_000_000)
        page = self.request('lin', '/orders/107')[2].decode()
        self.assertIn('30000 元', page)
        self.post('chen', 107, 'approve')
        self.assertEqual(self.detail(107)['status'], 'finance_pending')

    def test_cross_year_and_amount_revisions_retain_policy(self):
        self.at = BEFORE
        oid = self.create(4_000_000)
        self.post('lin', oid, 'submit')
        self.at = AFTER
        for order_id, threshold in ((oid, 5_000_000), (105, 5_000_000), (107, 3_000_000)):
            if order_id == 107:
                self.post('lin', order_id, 'submit')
            self.post('lin', order_id, 'amount', {'amount_cents': 6_000_000})
            self.post('chen', order_id, 'approve', {'version': 2})
            self.assertEqual(self.detail(order_id)['status'], 'finance_pending')
            self.post('lin', order_id, 'amount', {'amount_cents': 4_000_000})
            self.assertEqual(self.detail(order_id)['status'], 'submitted')
            before = self.snapshot()
            self.post('chen', order_id, 'approve', code=409)
            self.post('chen', order_id, 'approve', {'version': 2}, code=409)
            self.post('lin', order_id, 'amount', {'amount_cents': 4_000_000})
            self.assertEqual(self.snapshot(), before)
            self.post('chen', order_id, 'approve', {'version': 3})
            detail = self.detail(order_id)
            self.assertEqual(detail['threshold_cents'], threshold)
            self.assertEqual(detail['status'], 'approved' if threshold == 5_000_000 else 'finance_pending')
            with closing(sqlite3.connect(self.db)) as db:
                self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=? AND version>0 ORDER BY version', (order_id,)).fetchall(),
                                 [(1, 4_000_000), (2, 6_000_000), (3, 4_000_000)])

    def test_roles_and_completed_immutability(self):
        oid = self.create(3_000_000, 'jun')
        self.post('jun', oid, 'submit')
        self.post('jun', oid, 'approve', code=403)
        self.post('fang', oid, 'approve', code=403)
        self.post('mei', oid, 'approve', code=403)
        self.post('chen', oid, 'approve')
        self.post('jun', oid, 'approve', code=403)
        self.post('mei', oid, 'approve')
        before = self.snapshot()
        self.post('jun', oid, 'amount', {'amount_cents': 1}, code=403)
        self.assertEqual(self.snapshot(), before)
        self.post('lin', 107, 'submit')
        self.post('jun', 107, 'approve')
        self.post('jun', 107, 'approve', code=403)
        self.post('mei', 107, 'approve')

    def test_replays_and_conflicts(self):
        for actor, op, fields in (
            ('lin', 'submit', {'op_id': 'submit', 'version': 0}),
            ('chen', 'approve', {'op_id': 'dept', 'version': 1}),
            ('lin', 'amount', {'op_id': 'amount', 'amount_cents': 5_000_000}),
            ('chen', 'approve', {'op_id': 'dept2', 'version': 2}),
            ('mei', 'approve', {'op_id': 'finance', 'version': 2}),
        ):
            self.post(actor, 107, op, fields)
        before = self.snapshot()
        for actor, op, fields in (
            ('lin', 'submit', {'op_id': 'submit', 'version': 0}),
            ('chen', 'approve', {'op_id': 'dept', 'version': 1}),
            ('lin', 'amount', {'op_id': 'amount', 'amount_cents': 5_000_000}),
            ('mei', 'approve', {'op_id': 'finance', 'version': 2}),
        ):
            self.post(actor, 107, op, fields)
            self.post(actor, 107, op, {**fields, 'version': 999}, code=409)
        self.assertEqual(self.snapshot(), before)

    def test_handoff_migration_preserves_all_facts_and_retry(self):
        handoff = Path(__file__).with_name('handoff.sqlite3')
        self.db = self.db.with_name('handoff-copy.db')
        shutil.copyfile(handoff, self.db)
        before = self.snapshot()
        self.app = application(self.db, lambda: AFTER)
        application(self.db, lambda: AFTER)
        after = self.snapshot()
        self.assertEqual([r[:-1] for r in after['orders']], before['orders'])
        for table in ('order_versions', 'events', 'operations'):
            self.assertEqual(after[table], before[table])
        for row in before['orders']:
            self.assertEqual(self.detail(row[0])['threshold_cents'], None if row[6] == 'draft' else 5_000_000)
        for oid, actor, token, payload in before['operations']:
            op, fields = json.loads(payload)
            self.post(actor, oid, op, {**fields, 'op_id': token})
        self.assertEqual(self.snapshot(), after)

    def test_concurrent_replays_only_sign_once(self):
        self.post('lin', 107, 'submit')
        barrier = threading.Barrier(2)
        def approve():
            barrier.wait()
            return self.request('jun', '/orders/107/approve', {'op_id': 'same', 'version': 1})[0]
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(list(pool.map(lambda _: approve(), range(2))), [303, 303])
        result = self.detail(107)
        self.assertEqual(result['status'], 'finance_pending')
        self.assertEqual([e['kind'] for e in result['audit']].count('department_approved'), 1)

    def test_concurrent_revision_and_signature_are_serializable(self):
        self.post('lin', 107, 'submit')
        barrier = threading.Barrier(2)
        def operation(actor, op, fields):
            barrier.wait()
            return self.request(actor, f'/orders/107/{op}', fields)[0]
        with ThreadPoolExecutor(max_workers=2) as pool:
            approval = pool.submit(operation, 'chen', 'approve', {'version': 1})
            revision = pool.submit(operation, 'lin', 'amount', {'amount_cents': 2_000_000})
            self.assertIn(approval.result(), (303, 409))
            self.assertEqual(revision.result(), 303)
        result = self.detail(107)
        self.assertEqual((result['status'], result['version'], result['threshold_cents']),
                         ('submitted', 2, 3_000_000))
        self.assertEqual(result['audit'][-1]['kind'], 'amount_changed')

    def test_concurrent_details_have_consistent_revision_and_audit(self):
        self.post('lin', 107, 'submit')
        barrier = threading.Barrier(2)
        def revise():
            barrier.wait()
            for version in range(2, 32):
                self.post('lin', 107, 'amount', {'amount_cents': 4_000_000 + version})
        def read():
            barrier.wait()
            for _ in range(40):
                result = self.detail(107)
                version = result['version']
                self.assertEqual(result['audit'][-1]['version'], version)
                self.assertEqual(result['amount_cents'], 4_000_000 if version == 1 else 4_000_000 + version)
                self.assertEqual(result['threshold_cents'], 3_000_000)
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(revise), pool.submit(read)]
            for future in futures:
                future.result()

    def test_concurrent_startup_migrates_once(self):
        self.db = self.db.with_name('concurrent.db')
        seed(self.db)
        before = self.snapshot()
        barrier = threading.Barrier(2)
        def start():
            barrier.wait()
            return application(self.db, lambda: AFTER)
        with ThreadPoolExecutor(max_workers=2) as pool:
            apps = list(pool.map(lambda _: start(), range(2)))
        self.app = apps[0]
        self.assertEqual(self.detail(105)['threshold_cents'], 5_000_000)
        after = self.snapshot()
        self.assertEqual([r[:-1] for r in after['orders']], before['orders'])
        for table in ('order_versions', 'events', 'operations'):
            self.assertEqual(after[table], before[table])


if __name__ == '__main__':
    unittest.main()

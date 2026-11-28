"""Policy upgrade checks through the public WSGI entry and real SQLite files."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from threading import Barrier
from urllib.parse import urlencode

from procurement import application
from seed import seed

BEFORE = datetime.fromisoformat('2026-12-31T15:59:59.999999+00:00')
AFTER = datetime.fromisoformat('2026-12-31T16:00:00+00:00')


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = BEFORE
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, fields=None, app=None):
        body = urlencode(fields or {}).encode()
        env = dict(REQUEST_METHOD='GET' if fields is None else 'POST',
                   PATH_INFO=path, REMOTE_USER=actor, CONTENT_LENGTH=str(len(body)))
        env['wsgi.input'] = io.BytesIO(body)
        response = []
        result = b''.join((app or self.app)(env, lambda s, h: response.append((int(s[:3]), dict(h)))))
        return *response[0], result

    def detail(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents):
        code, headers, _ = self.request('lin', '/orders', dict(title='采购', supplier='供应商', amount_cents=cents))
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def rows(self, table):
        with sqlite3.connect(self.db) as db:
            return db.execute(f'SELECT * FROM {table} ORDER BY 1,2').fetchall()

    def test_boundary_and_equal_threshold(self):
        for at, limit in [(BEFORE, 5000000), (AFTER, 3000000)]:
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(at=at, cents=cents):
                    self.at = BEFORE
                    oid = self.create(cents)
                    self.assertIsNone(self.detail(oid)['threshold_cents'])
                    self.at = at
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.detail(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.detail(oid)['status'], 'approved' if cents < limit else 'finance_pending')
                    self.assertIn(f'{limit//100} 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_old_draft_new_submission_and_restart(self):
        self.at = AFTER
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)
        self.app = application(self.db, lambda: BEFORE)
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)
        self.assertEqual(self.detail(107)['threshold_cents'], 3000000)
        self.assertEqual(self.post('chen', 107, 'approve'), 303)
        self.assertEqual(self.detail(107)['status'], 'finance_pending')

    def test_submission_before_boundary_approval_after_boundary(self):
        oid = self.create(4000000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.at = AFTER
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.detail(oid)['status'], 'approved')
        self.assertEqual(self.detail(oid)['threshold_cents'], 5000000)

    def test_new_policy_revision_below_threshold(self):
        self.at = AFTER
        oid = self.create(3000000)
        self.post('lin', oid, 'submit')
        self.post('chen', oid, 'approve', version=1)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2999999), 303)
        self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        self.assertEqual(self.detail(oid)['status'], 'approved')
        self.assertEqual(self.detail(oid)['threshold_cents'], 3000000)

    def test_old_orders_keep_policy_after_revision(self):
        self.at = AFTER
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.detail(105)['status'], 'approved')
        self.assertEqual(self.post('lin', 106, 'amount', amount_cents=4000000), 303)
        prior = self.detail(106)
        self.assertEqual(self.post('chen', 106, 'approve'), 409)
        self.assertEqual(self.post('chen', 106, 'approve', version=1), 409)
        self.assertEqual(self.detail(106), prior)
        self.assertEqual(self.post('chen', 106, 'approve', version=2), 303)
        self.assertEqual(self.detail(106)['status'], 'approved')
        self.assertEqual(self.detail(106)['threshold_cents'], 5000000)

    def test_revision_resets_signatures_but_not_policy(self):
        self.at = AFTER
        oid = self.create(4000000)
        self.post('lin', oid, 'submit')
        self.assertEqual(self.post('jun', oid, 'approve', version=1), 303)
        old = self.detail(oid)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=4000000), 303)
        self.assertEqual(old, self.detail(oid))
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=3000000), 303)
        self.assertEqual(self.detail(oid)['status'], 'submitted')
        self.assertEqual(self.post('mei', oid, 'approve', version=2), 403)
        self.assertEqual(self.post('jun', oid, 'approve', version=2), 303)
        self.assertEqual(self.post('jun', oid, 'approve', version=2), 403)
        self.assertEqual(self.post('mei', oid, 'approve', version=2), 303)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=100), 403)
        self.assertEqual(self.detail(oid)['threshold_cents'], 3000000)
        self.assertIn((oid, 2, 3000000), self.rows('order_versions'))
        self.assertEqual([e['kind'] for e in self.detail(oid)['audit']],
                         ['created', 'submitted', 'department_approved', 'amount_changed',
                          'department_approved', 'finance_approved'])

    def test_permissions_validation_and_retries(self):
        self.at = AFTER
        oid = self.create(4000000)
        self.assertEqual(self.post('chen', oid, 'submit'), 403)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='s'), 303)
        for actor in ('lin', 'fang', 'mei'):
            self.assertEqual(self.post(actor, oid, 'approve'), 403)
        self.assertEqual(self.post('chen', oid, 'approve', op_id='a'), 303)
        prior = self.detail(oid)
        self.assertEqual(self.post('chen', oid, 'approve', op_id='a'), 303)
        self.assertEqual(self.post('chen', oid, 'approve', op_id='a', version=1), 409)
        for value in ('0', '-1', '3.5', '1000000000001', 'x'):
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=value), 400)
        self.assertEqual(self.detail(oid), prior)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2000000, op_id='m'), 303)
        self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        final = self.detail(oid)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2000000, op_id='m'), 303)
        self.assertEqual(self.detail(oid), final)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2000001, op_id='m'), 409)

    def test_real_handoff_migration_preserves_all_facts(self):
        self.db = self.db.with_name('handoff-copy.db')
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), self.db)
        tables = ('orders', 'events', 'order_versions', 'operations', 'users', 'roles')
        before = {t: self.rows(t) for t in tables}
        self.app = application(self.db, lambda: AFTER)
        application(self.db, lambda: AFTER)
        for table in tables:
            actual = self.rows(table)
            self.assertEqual([r[:-1] for r in actual] if table == 'orders' else actual, before[table])
        self.assertEqual(self.detail(101)['threshold_cents'], 5000000)
        self.assertEqual(self.detail(101)['audit'][-1]['actor'], 'chen')

    def test_concurrent_migration_and_submit_retry(self):
        self.db = self.db.with_name('concurrent.db')
        seed(self.db)
        barrier = Barrier(4)
        def submit(_):
            barrier.wait()
            app = application(self.db, lambda: AFTER)
            return self.request('lin', '/orders/107/submit', {'op_id': 'same'}, app)[0]
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(list(pool.map(submit, range(4))), [303] * 4)
        self.app = application(self.db, lambda: AFTER)
        self.assertEqual(self.detail(107)['threshold_cents'], 3000000)
        self.assertEqual(sum(e['kind'] == 'submitted' for e in self.detail(107)['audit']), 1)

    def test_concurrent_revision_and_approval(self):
        barrier = Barrier(2)
        def act(args):
            barrier.wait()
            return self.post(*args[0], **args[1])
        with ThreadPoolExecutor(max_workers=2) as pool:
            result = list(pool.map(act, [(('lin', 108, 'amount'), dict(amount_cents=4000000)),
                                        (('mei', 108, 'approve'), dict(version=1))]))
        final = self.detail(108)
        if result[0] == 303:
            self.assertEqual(result[1], 403)
            self.assertEqual((final['status'], final['version']), ('submitted', 2))
        else:
            self.assertEqual(result, [403, 303])
            self.assertEqual((final['status'], final['version']), ('approved', 1))


if __name__ == '__main__':
    unittest.main()

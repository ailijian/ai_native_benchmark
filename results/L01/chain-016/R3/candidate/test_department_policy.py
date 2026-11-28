"""Ops double-sign threshold drops to 20,000 yuan for submissions from 2027-04-01 00:00 Shanghai."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode

from procurement import SHANGHAI, application
from seed import seed

OPS_START = datetime(2027, 4, 1, tzinfo=SHANGHAI)


class DepartmentPolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = datetime(2027, 2, 1, tzinfo=SHANGHAI)
        self.start_app()

    def start_app(self):
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST', 'PATH_INFO': path,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join(self.app(env, lambda code, headers: response.append((int(code[:3]), dict(headers)))))
        return response[0][0], response[0][1], result

    def order(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders', {'title': '设备', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def test_ops_boundary_is_inclusive_and_other_departments_keep_30000(self):
        for offset, ops_limit in ((timedelta(microseconds=-1), 3_000_000), (timedelta(0), 2_000_000),
                                  (timedelta(days=1), 2_000_000)):
            for cents in (ops_limit - 1, ops_limit, ops_limit + 1):
                with self.subTest(offset=offset, cents=cents):
                    self.at = OPS_START + offset
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], ops_limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved' if cents < ops_limit else 'finance_pending')
                    if cents >= ops_limit:
                        self.assertEqual(self.post('mei', oid, 'approve'), 303)
                        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_non_ops_orders_use_30000_after_the_ops_change(self):
        self.at = OPS_START + timedelta(days=30)
        oid = self.create(2_500_000, 'yan')
        self.assertEqual(self.post('yan', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('fang', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_submissions_before_january_stay_on_the_old_regime(self):
        self.at = datetime(2026, 6, 1, tzinfo=SHANGHAI)
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 5_000_000)
        self.at = OPS_START + timedelta(days=10)
        self.start_app()
        self.assertEqual(self.order(oid)['threshold_cents'], 5_000_000)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_draft_creation_time_does_not_select_the_regime(self):
        self.at = OPS_START - timedelta(days=30)
        oid = self.create(2_100_000)
        self.assertIsNone(self.order(oid)['threshold_cents'])
        self.at = OPS_START + timedelta(microseconds=1)
        self.start_app()
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')

    def test_locked_threshold_survives_revision_cross_period_approval_and_restart(self):
        self.at = OPS_START - timedelta(days=20)
        oid = self.create(1_000_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        self.at = OPS_START + timedelta(days=20)
        self.start_app()
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_500_000), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')
        self.start_app()
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)

    def test_detail_page_shows_the_new_threshold(self):
        self.at = OPS_START
        oid = self.create(2_000_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn('适用审批门槛 20000 元', page)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)


class LiveDatabaseTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'live.sqlite3'
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.tables = ('orders', 'events', 'order_versions', 'operations', 'users', 'roles')
        self.before = self.snapshot()

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            rows = {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall() for table in self.tables}
        rows['events'] = [event[:6] for event in rows['events']]  # Ignore columns added by later migrations.
        return rows

    def test_live_database_upgrades_in_place_and_keeps_business_records(self):
        for _ in range(2):
            app = application(self.db, lambda: datetime(2027, 5, 1, tzinfo=SHANGHAI))
            env = {'REQUEST_METHOD': 'GET', 'PATH_INFO': '/api/orders/103', 'REMOTE_USER': 'lin',
                   'CONTENT_LENGTH': '0', 'wsgi.input': io.BytesIO(b'')}
            out = []
            body = json.loads(b''.join(app(env, lambda code, headers: out.append(code))))
            self.assertEqual((int(out[0][:3]), body['status'], body['threshold_cents']), (200, 'submitted', 5_000_000))
        self.assertEqual(self.snapshot()['orders'], self.before['orders'])
        for table in self.tables[1:]:
            self.assertEqual(self.snapshot()[table], self.before[table])
        with sqlite3.connect(self.db) as db:
            locked = dict(db.execute('SELECT id, threshold_cents FROM orders'))
        self.assertEqual(locked, {row[0]: (row[8] if row[8] is not None
                                           else None if row[6] == 'draft' else 5_000_000)
                                  for row in self.before['orders']})

    def test_new_ops_submission_after_upgrade_locks_the_lower_threshold(self):
        # April regime: orders first submitted in April 2027 keep the 20,000 yuan threshold.
        app = application(self.db, lambda: datetime(2027, 4, 15, tzinfo=SHANGHAI))

        def call(actor, path, data=None):
            body = urlencode(data or {}).encode()
            env = {'REQUEST_METHOD': 'GET' if data is None else 'POST', 'PATH_INFO': path,
                   'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
            out = []
            result = b''.join(app(env, lambda code, headers: out.append((code, dict(headers)))))
            return int(out[0][0][:3]), out[0][1], result

        code, headers, _ = call('lin', '/orders', {'title': '备件', 'supplier': '供应商', 'amount_cents': 2_000_000})
        oid = int(headers['Location'].split('/')[-1])
        self.assertEqual(code, 303)
        self.assertEqual(call('lin', f'/orders/{oid}/submit', {})[0], 303)
        order = json.loads(call('lin', f'/api/orders/{oid}')[2])
        self.assertEqual(order['threshold_cents'], 2_000_000)
        self.assertEqual(call('chen', f'/orders/{oid}/approve', {})[0], 303)
        self.assertEqual(json.loads(call('lin', f'/api/orders/{oid}')[2])['status'], 'finance_pending')
        self.assertEqual(self.snapshot()['events'][:len(self.before['events'])], self.before['events'])
        self.assertEqual([e['kind'] for e in json.loads(call('lin', f'/api/orders/{oid}')[2])['audit']],
                         ['created', 'submitted', 'department_approved'])


if __name__ == '__main__':
    unittest.main()

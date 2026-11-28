import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode

from procurement import SHANGHAI, application
from seed import seed


class DeptPolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = datetime(2027, 1, 1, tzinfo=SHANGHAI)
        self.restart()

    def restart(self):
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join(self.app(env, lambda code, headers: response.append((int(code[:3]), dict(headers)))))
        return response[0][0], response[0][1], result

    def order(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
            {'title': '设备', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def test_ops_boundary_and_inclusive_amounts(self):
        start = datetime(2027, 4, 1, tzinfo=SHANGHAI)
        for offset, limit in ((timedelta(microseconds=-1), 3_000_000),
                              (timedelta(0), 2_000_000),
                              (timedelta(microseconds=1), 2_000_000)):
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(offset=offset, cents=cents):
                    self.at = start + offset
                    oid = self.create(3_500_000)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.post('lin', oid, 'amount', amount_cents=cents, version=1), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved' if cents < limit else 'finance_pending')

    def test_other_departments_keep_three_myriad_limit(self):
        self.at = datetime(2027, 4, 1, tzinfo=SHANGHAI)
        for cents, expected in ((2_000_000, 'approved'), (3_000_000, 'finance_pending')):
            with self.subTest(cents=cents):
                oid = self.create(cents, 'yan')
                self.assertEqual(self.post('yan', oid, 'submit'), 303)
                self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
                self.assertEqual(self.post('fang', oid, 'approve'), 303)
                self.assertEqual(self.order(oid)['status'], expected)

    def test_draft_creation_time_does_not_decide_policy(self):
        self.at = datetime(2026, 12, 1, tzinfo=SHANGHAI)
        before_year = self.create(2_500_000)
        self.at = datetime(2027, 3, 15, tzinfo=SHANGHAI)
        before_april = self.create(2_500_000)
        self.assertIsNone(self.order(before_april)['threshold_cents'])
        self.at = datetime(2027, 2, 1, tzinfo=SHANGHAI)
        self.assertEqual(self.post('lin', before_year, 'submit'), 303)
        self.assertEqual(self.order(before_year)['threshold_cents'], 3_000_000)
        self.at = datetime(2027, 4, 2, tzinfo=SHANGHAI)
        self.assertEqual(self.post('lin', before_april, 'submit'), 303)
        self.assertEqual(self.order(before_april)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', before_april, 'approve'), 303)
        self.assertEqual(self.order(before_april)['status'], 'finance_pending')

    def test_locked_threshold_survives_edits_periods_and_restarts(self):
        # Ops order submitted before April keeps its locked 3,000,000 limit.
        self.at = datetime(2027, 3, 31, 23, 59, 59, tzinfo=SHANGHAI)
        pre = self.create(2_500_000)
        self.assertEqual(self.post('lin', pre, 'submit'), 303)
        self.at = datetime(2027, 4, 15, tzinfo=SHANGHAI)
        self.restart()
        self.assertEqual(self.post('chen', pre, 'approve'), 303)
        self.assertEqual(self.order(pre)['status'], 'approved')
        # Ops order submitted after April keeps 2,000,000 across revisions and restarts.
        post = self.create(1_500_000)
        self.assertEqual(self.post('lin', post, 'submit'), 303)
        self.assertEqual(self.order(post)['threshold_cents'], 2_000_000)
        self.at = datetime(2027, 6, 1, tzinfo=SHANGHAI)
        self.restart()
        self.assertEqual(self.post('lin', post, 'amount', amount_cents=2_500_000, version=1), 303)
        self.assertEqual(self.order(post)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', post, 'approve', version=2), 303)
        self.assertEqual(self.order(post)['status'], 'finance_pending')
        # Legacy orders retain the original 5,000,000 regime.
        self.assertEqual(self.order(105)['threshold_cents'], 5_000_000)
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.order(105)['status'], 'approved')

    def test_live_database_upgrades_in_place(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        def business_rows(database):
            # Compare the pre-upgrade columns; later migrations may append threshold_cents and reason.
            with sqlite3.connect(database) as db:
                rows = []
                for table in ('users', 'roles', 'orders', 'events', 'order_versions'):
                    if table == 'orders':
                        select = 'SELECT id,title,supplier,amount_cents,department,requester,status,version'
                    elif table == 'events':
                        select = 'SELECT id,order_id,kind,actor,happened_at,version'
                    else:
                        select = 'SELECT *'
                    rows.append(db.execute(f'{select} FROM {table} ORDER BY rowid').fetchall())
                return rows
        business = business_rows(self.db)
        for _ in range(2):
            self.restart()
            self.assertEqual(business_rows(self.db), business)
        for oid in (101, 102, 103, 104, 105, 106, 108, 109):
            self.assertEqual(self.order(oid)['threshold_cents'], 5_000_000)
        self.assertIsNone(self.order(107)['threshold_cents'])
        self.at = datetime(2027, 4, 1, tzinfo=SHANGHAI)
        self.restart()
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.order(107)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', 107, 'approve'), 303)
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.assertIn('20000 元', self.request('lin', '/orders/107')[2].decode())


if __name__ == '__main__':
    unittest.main()

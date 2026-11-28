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


class OpsPolicyV2Tests(unittest.TestCase):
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

    def test_ops_may_boundary_and_inclusive_amounts(self):
        start = datetime(2027, 5, 1, tzinfo=SHANGHAI)
        for offset, limit in ((timedelta(microseconds=-1), 2_000_000),
                              (timedelta(0), 2_500_000),
                              (timedelta(microseconds=1), 2_500_000)):
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(offset=offset, cents=cents):
                    self.at = start + offset
                    oid = self.create(3_500_000)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.post('lin', oid, 'amount', amount_cents=cents, version=1), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved' if cents < limit else 'finance_pending')

    def test_other_departments_keep_three_myriad_limit_after_may(self):
        self.at = datetime(2027, 5, 1, tzinfo=SHANGHAI)
        for cents, expected in ((2_500_000, 'approved'), (3_000_000, 'finance_pending')):
            with self.subTest(cents=cents):
                oid = self.create(cents, 'yan')
                self.assertEqual(self.post('yan', oid, 'submit'), 303)
                self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
                self.assertEqual(self.post('fang', oid, 'approve'), 303)
                self.assertEqual(self.order(oid)['status'], expected)

    def test_april_ops_regime_stays_locked_into_may(self):
        self.at = datetime(2027, 4, 15, tzinfo=SHANGHAI)
        april = self.create(1_500_000)
        self.assertEqual(self.post('lin', april, 'submit'), 303)
        self.assertEqual(self.order(april)['threshold_cents'], 2_000_000)
        self.at = datetime(2027, 5, 2, tzinfo=SHANGHAI)
        self.restart()
        self.assertEqual(self.post('lin', april, 'amount', amount_cents=2_400_000, version=1), 303)
        self.assertEqual(self.order(april)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', april, 'approve', version=2), 303)
        self.assertEqual(self.order(april)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', april, 'approve', version=2), 303)
        self.assertEqual(self.order(april)['status'], 'approved')

    def test_draft_first_submitted_in_may_uses_new_ops_limit(self):
        self.at = datetime(2027, 4, 20, tzinfo=SHANGHAI)
        oid = self.create(2_300_000)
        self.assertIsNone(self.order(oid)['threshold_cents'])
        self.at = datetime(2027, 5, 1, tzinfo=SHANGHAI)
        self.restart()
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_500_000)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_locked_three_and_five_myriad_regimes_survive_may(self):
        self.at = datetime(2027, 2, 1, tzinfo=SHANGHAI)
        winter = self.create(2_600_000)
        self.assertEqual(self.post('lin', winter, 'submit'), 303)
        self.at = datetime(2027, 5, 3, tzinfo=SHANGHAI)
        self.restart()
        self.assertEqual(self.order(winter)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('chen', winter, 'approve'), 303)
        self.assertEqual(self.order(winter)['status'], 'approved')
        self.assertEqual(self.order(105)['threshold_cents'], 5_000_000)
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.order(105)['status'], 'approved')

    def test_live_database_facts_are_preserved(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        def business_rows():
            with sqlite3.connect(self.db) as db:
                return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                        for table in ('users', 'roles', 'orders', 'events', 'order_versions', 'operations')}
        before = business_rows()
        for _ in range(2):
            self.restart()
            self.assertEqual(business_rows(), before)
        expected = {101: 5_000_000, 102: 5_000_000, 103: 5_000_000, 104: 5_000_000,
                    105: 5_000_000, 106: 5_000_000, 107: None, 108: 5_000_000,
                    109: 5_000_000, 110: 3_000_000, 111: 2_000_000, 112: 3_000_000,
                    113: 2_000_000, 114: None}
        for oid, threshold in expected.items():
            self.assertEqual(self.order(oid)['threshold_cents'], threshold)
        self.assertEqual(business_rows(), before)

    def test_live_new_ops_submission_locks_may_limit(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.at = datetime(2027, 5, 1, tzinfo=SHANGHAI)
        self.restart()
        self.assertEqual(self.post('lin', 114, 'submit'), 303)
        order = self.order(114)
        self.assertEqual(order['threshold_cents'], 2_500_000)
        self.assertEqual(self.post('chen', 114, 'approve'), 303)
        self.assertEqual(self.order(114)['status'], 'approved')
        self.assertIn('25000 元', self.request('lin', '/orders/114')[2].decode())
        self.assertEqual(self.order(113)['threshold_cents'], 2_000_000)
        self.assertEqual(self.order(111)['threshold_cents'], 2_000_000)
        self.assertEqual(self.order(110)['threshold_cents'], 3_000_000)


if __name__ == '__main__':
    unittest.main()

import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlencode

from procurement import application


APRIL = datetime(2027, 3, 31, 16, tzinfo=timezone.utc)  # 2027-04-01 00:00 Shanghai
JANUARY = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)  # 2027-01-01 00:00 Shanghai


class OpsPolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.at = APRIL
        self.app = None

    def make_app(self):
        self.app = application(self.db, lambda: self.at)
        return self.app

    def request(self, actor, path, data=None):
        assert self.app is not None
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

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            snapshots = {}
            for table in ('orders', 'events', 'order_versions', 'operations'):
                if table == 'events':
                    # The cancel upgrade appends a nullable reason column; compare shared fields.
                    rows = db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY rowid').fetchall()
                else:
                    rows = db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                snapshots[table] = rows
            return snapshots

    def test_live_upgrade_preserves_records_and_locks_old_regime(self):
        before = self.snapshot()
        self.make_app()
        after = self.snapshot()
        for table in ('events', 'order_versions', 'operations'):
            self.assertEqual(after[table], before[table])
        with sqlite3.connect(self.db) as db:
            rows = {row[0]: row[-1] for row in db.execute('SELECT * FROM orders ORDER BY id')}
        self.assertEqual(rows[107], None)  # draft keeps NULL until first submit
        for oid in (101, 102, 103, 104, 105, 106, 108, 109):
            self.assertEqual(rows[oid], 5_000_000)  # already submitted keeps old regime
        self.make_app()  # restart is idempotent
        self.assertEqual(self.snapshot(), after)
        # 106 is an ops order of exactly 2,000,000 fen but stays locked to 5,000,000 fen.
        self.assertEqual(self.post('chen', 106, 'approve'), 303)
        self.assertEqual(self.order(106)['status'], 'approved')
        self.assertEqual(self.order(106)['threshold_cents'], 5_000_000)

    def test_ops_boundary_at_2027_04_01_shanghai(self):
        self.at = APRIL - timedelta(microseconds=1)
        self.make_app()
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        self.at = APRIL
        self.make_app()
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)

    def test_department_split_and_inclusive_threshold(self):
        self.make_app()
        for cents, expected in ((1_999_999, 'approved'), (2_000_000, 'finance_pending')):
            with self.subTest(cents=cents):
                oid = self.create(cents)
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
                self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
                self.assertEqual(self.post('chen', oid, 'approve'), 303)
                self.assertEqual(self.order(oid)['status'], expected)
        sales = self.create(2_500_000, 'yan')
        self.assertEqual(self.post('yan', sales, 'submit'), 303)
        self.assertEqual(self.order(sales)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('fang', sales, 'approve'), 303)
        self.assertEqual(self.order(sales)['status'], 'approved')

    def test_draft_created_earlier_uses_department_at_first_submit(self):
        self.at = JANUARY
        self.make_app()
        oid = self.create(2_500_000)
        self.assertIsNone(self.order(oid)['threshold_cents'])
        self.at = APRIL
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertIn('20000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_locked_threshold_survives_revision_period_change_restart(self):
        self.at = JANUARY
        self.make_app()
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        self.at = APRIL + timedelta(days=30)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_000_000), 303)
        self.make_app()  # restart after the period change
        order = self.order(oid)
        self.assertEqual(order['threshold_cents'], 3_000_000)
        self.assertEqual(order['version'], 2)
        # Under a freshly chosen ops regime 2,000,000 fen would demand dual sign; the locked
        # 3,000,000 fen regime keeps it single-sign.
        self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_replay_semantics_under_new_regime(self):
        self.make_app()
        oid = self.create(4_000_000)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='s1'), 303)
        before = self.order(oid), self.snapshot()
        self.at = APRIL + timedelta(days=365)
        self.make_app()
        self.assertEqual(self.post('lin', oid, 'submit', op_id='s1'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='s1', version=2), 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)


if __name__ == '__main__':
    unittest.main()

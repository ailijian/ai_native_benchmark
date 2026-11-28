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
from seed import seed

OPS_EDGE = datetime(2027, 3, 31, 16, tzinfo=timezone.utc)  # 2027-04-01 00:00 Shanghai
OPS_EDGE2 = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)  # 2027-05-01 00:00 Shanghai


class OpsPhaseTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.tmp = Path(directory.name)
        self.at = OPS_EDGE
        self.load(self.tmp / 'orders.db', seed)

    def load(self, database, builder=seed):
        if database.exists():
            self.db = database
            self.app = application(database, lambda: self.at)
            return
        builder(database)
        self.db = database
        self.app = application(database, lambda: self.at)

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

    def test_phase_boundary_by_department(self):
        for offset, ops_limit in ((-1, 3_000_000), (0, 2_000_000), (1, 2_000_000)):
            for actor, head, expected in (('lin', 'chen', ops_limit), ('yan', 'fang', 3_000_000)):
                with self.subTest(offset=offset, actor=actor):
                    self.load(self.tmp / f'boundary-{offset}-{actor}.db')
                    self.at = OPS_EDGE + timedelta(microseconds=offset)
                    oid = self.create(2_500_000, actor)
                    self.assertEqual(self.post(actor, oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], expected)

    def test_new_ops_limit_is_inclusive(self):
        self.at = OPS_EDGE + timedelta(minutes=5)
        for cents, final in ((1_999_999, 'approved'), (2_000_000, 'finance_pending')):
            with self.subTest(cents=cents):
                self.load(self.tmp / f'inclusive-{cents}.db')
                oid = self.create(cents)
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
                self.assertEqual(self.post('chen', oid, 'approve'), 303)
                order = self.order(oid)
                self.assertEqual((order['status'], order['threshold_cents']), (final, 2_000_000))
                if final == 'finance_pending':
                    self.assertEqual(self.post('mei', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved')
                self.assertIn('20000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_draft_creation_time_does_not_pick_regime(self):
        self.at = OPS_EDGE - timedelta(days=30)
        oid = self.create(2_500_000)
        self.at = OPS_EDGE + timedelta(days=1)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)

    def test_locked_threshold_survives_revision_cross_period_approval_and_restart(self):
        # Submitted just before the ops phase: locked to 3,000,000 for its whole life.
        self.at = OPS_EDGE - timedelta(microseconds=1)
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.at = OPS_EDGE + timedelta(days=10)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_000_000, version='1'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('chen', oid, 'approve', version='2'), 303)
        order = self.order(oid)
        self.assertEqual(order['status'], 'approved')  # 2,000,000 < locked 3,000,000
        self.assertEqual(order['threshold_cents'], 3_000_000)
        # The restarted application keeps the locked regime and replays the revision history.
        self.load(self.db)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        with sqlite3.connect(self.db) as db:
            self.assertEqual([tuple(r) for r in db.execute(
                'SELECT version, amount_cents FROM order_versions WHERE order_id=? ORDER BY version', (oid,))],
                [(0, 2_500_000), (1, 2_500_000), (2, 2_000_000)])

    def test_phase2_boundary_by_department(self):
        for offset, ops_limit in ((-1, 2_000_000), (0, 2_500_000), (1, 2_500_000)):
            for actor, expected in (('lin', ops_limit), ('yan', 3_000_000)):
                with self.subTest(offset=offset, actor=actor):
                    self.load(self.tmp / f'phase2-{offset}-{actor}.db')
                    self.at = OPS_EDGE2 + timedelta(microseconds=offset)
                    oid = self.create(2_500_000, actor)
                    self.assertEqual(self.post(actor, oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], expected)

    def test_phase2_limit_is_inclusive(self):
        self.at = OPS_EDGE2 + timedelta(minutes=5)
        for cents, final in ((2_499_999, 'approved'), (2_500_000, 'finance_pending')):
            with self.subTest(cents=cents):
                self.load(self.tmp / f'phase2-inclusive-{cents}.db')
                oid = self.create(cents)
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
                self.assertEqual(self.post('chen', oid, 'approve'), 303)
                order = self.order(oid)
                self.assertEqual((order['status'], order['threshold_cents']), (final, 2_500_000))
                if final == 'finance_pending':
                    self.assertEqual(self.post('mei', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved')
                self.assertIn('25000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_april_draft_first_submit_in_may_picks_phase2(self):
        self.at = OPS_EDGE + timedelta(days=20)
        oid = self.create(2_400_000)
        self.at = OPS_EDGE2 + timedelta(days=1)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_500_000)

    def test_april_locked_threshold_survives_may(self):
        self.at = OPS_EDGE + timedelta(minutes=1)
        oid = self.create(2_400_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.at = OPS_EDGE2 + timedelta(days=2)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_500_000, version='1'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', oid, 'approve', version='2'), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')  # 2,500,000 >= locked 2,000,000
        self.load(self.db)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertIn('20000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_live_database_upgrades_in_place(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        with sqlite3.connect(self.db) as check:
            before = {t: check.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall()
                      for t in ('users', 'roles', 'orders', 'events', 'order_versions', 'operations')}
        self.at = OPS_EDGE + timedelta(days=15)
        for _ in range(2):  # repeated in-place startup must be idempotent
            self.load(self.db, builder=lambda path: None)
            with sqlite3.connect(self.db) as check:
                after = {t: check.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall()
                         for t in before}
            self.assertEqual(after, before)
        for oid in (102, 105, 106, 109):
            self.assertEqual(self.order(oid)['threshold_cents'], 5_000_000)
        self.assertIsNone(self.order(107)['threshold_cents'])
        # Regimes locked on live records survive the upgrade untouched.
        for oid, locked in ((110, 3_000_000), (111, 2_000_000), (112, 3_000_000), (113, 2_000_000)):
            self.assertEqual(self.order(oid)['threshold_cents'], locked)
        # Legacy regime keeps its own approval outcome after the upgrade.
        self.assertEqual(self.post('chen', 106, 'approve'), 303)
        self.assertEqual(self.order(106)['status'], 'approved')
        # April submissions still pick the 2,000,000 ops regime; other departments stay at 3,000,000.
        ops = self.create(2_500_000)
        self.assertEqual(self.post('lin', ops, 'submit'), 303)
        self.assertEqual(self.order(ops)['threshold_cents'], 2_000_000)
        sales = self.create(2_500_000, 'yan')
        self.assertEqual(self.post('yan', sales, 'submit'), 303)
        self.assertEqual(self.order(sales)['threshold_cents'], 3_000_000)

    def test_live_locked_orders_ignore_the_may_phase(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.load(self.db, builder=lambda path: None)
        self.at = OPS_EDGE2 + timedelta(hours=3)
        # Order 111 locked 2,000,000 in April: revisions and approvals keep comparing to it.
        self.assertEqual(self.post('lin', 111, 'amount', amount_cents=2_400_000, version='2'), 303)
        self.assertEqual(self.order(111)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', 111, 'approve', version='3'), 303)
        self.assertEqual(self.order(111)['status'], 'finance_pending')  # 2,400,000 >= locked 2,000,000
        self.assertEqual(self.post('mei', 111, 'approve', version='3'), 303)
        self.assertEqual(self.order(111)['status'], 'approved')
        self.assertEqual(self.order(113)['threshold_cents'], 2_000_000)
        # The draft created 2027-04-30 takes 2,500,000 at its first successful submit.
        self.assertEqual(self.post('lin', 114, 'submit'), 303)
        self.assertEqual(self.order(114)['threshold_cents'], 2_500_000)
        self.assertIn('25000 元', self.request('lin', '/orders/114')[2].decode())
        new = self.create(2_600_000, 'yan')
        self.assertEqual(self.post('yan', new, 'submit'), 303)
        self.assertEqual(self.order(new)['threshold_cents'], 3_000_000)
        self.assertEqual(self.order(113)['status'], 'cancelled')

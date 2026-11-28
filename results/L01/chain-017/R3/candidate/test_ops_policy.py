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
MAY = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)  # 2027-05-01 00:00 Shanghai
JANUARY = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)  # 2027-01-01 00:00 Shanghai


class OpsPolicyHarness(unittest.TestCase):
    # Clock defaults to the April regime; subclasses override self.at before make_app.
    START_AT = APRIL

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.at = self.START_AT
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


class OpsPolicyTests(OpsPolicyHarness):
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



class OpsPhase2PolicyTests(OpsPolicyHarness):
    """Clock at 2027-05-01 00:00 Shanghai: ops new submissions use 2,500,000 fen."""

    START_AT = MAY

    def test_ops_boundary_at_2027_05_01_shanghai(self):
        self.at = MAY - timedelta(microseconds=1)
        self.make_app()
        oid = self.create(2_300_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.at = MAY
        self.make_app()
        oid = self.create(2_300_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_500_000)

    def test_may_department_split_and_inclusive_threshold(self):
        self.make_app()
        for cents, expected in ((2_499_999, 'approved'), (2_500_000, 'finance_pending')):
            with self.subTest(cents=cents):
                oid = self.create(cents)
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
                self.assertEqual(self.order(oid)['threshold_cents'], 2_500_000)
                self.assertEqual(self.post('chen', oid, 'approve'), 303)
                self.assertEqual(self.order(oid)['status'], expected)
        under = self.create(2_500_000, 'yan')
        self.assertEqual(self.post('yan', under, 'submit'), 303)
        self.assertEqual(self.order(under)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('fang', under, 'approve'), 303)
        self.assertEqual(self.order(under)['status'], 'approved')
        sales = self.create(3_000_000, 'yan')
        self.assertEqual(self.post('yan', sales, 'submit'), 303)
        self.assertEqual(self.order(sales)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('fang', sales, 'approve'), 303)
        self.assertEqual(self.order(sales)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', sales, 'approve'), 303)
        self.assertEqual(self.order(sales)['status'], 'approved')

    def test_may_html_detail_states_phase2_threshold(self):
        self.make_app()
        oid = self.create(2_300_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertIn('适用审批门槛 25000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_april_draft_first_submit_in_may_uses_phase2(self):
        self.at = MAY - timedelta(days=1)
        self.make_app()
        oid = self.create(2_300_000)
        self.assertIsNone(self.order(oid)['threshold_cents'])
        self.at = MAY
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_500_000)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_locked_april_and_earlier_regimes_survive_phase2(self):
        before = self.snapshot()
        self.make_app()
        self.assertEqual(self.snapshot(), before)
        with sqlite3.connect(self.db) as db:
            rows = {row[0]: row[-1] for row in db.execute('SELECT * FROM orders ORDER BY id')}
        for oid, locked in ((101, 5_000_000), (106, 5_000_000), (110, 3_000_000),
                            (111, 2_000_000), (112, 3_000_000), (113, 2_000_000)):
            self.assertEqual(rows[oid], locked)
        # 111 was first submitted in April: its locked 2,000,000 fen regime still demands dual
        # sign at 2,300,000 fen, although the May regime alone would allow a single signature.
        self.assertEqual(self.post('chen', 111, 'approve', version=2), 303)
        order = self.order(111)
        self.assertEqual((order['status'], order['threshold_cents']), ('finance_pending', 2_000_000))
        # An April-created order keeps its 3,000,000 fen regime when revised after the May switch.
        self.assertEqual(self.post('lin', 110, 'amount', amount_cents=2_300_000, version=1), 303)
        order = self.order(110)
        self.assertEqual((order['threshold_cents'], order['version']), (3_000_000, 2))
        self.assertEqual(self.post('chen', 110, 'approve', version=2), 303)
        self.assertEqual(self.order(110)['status'], 'approved')
        # The already cancelled April order stays untouched.
        self.assertEqual(self.post('lin', 113, 'cancel', reason='重复单'), 409)
        self.assertEqual(self.order(113)['status'], 'cancelled')

    def test_live_maydraft_submits_under_phase2(self):
        self.make_app()
        order = self.order(114)
        self.assertEqual((order['status'], order['threshold_cents']), ('draft', None))
        self.assertEqual(self.post('lin', 114, 'submit'), 303)
        order = self.order(114)
        self.assertEqual((order['status'], order['threshold_cents'], order['version']),
                         ('submitted', 2_500_000, 1))
        self.assertEqual(self.post('chen', 114, 'approve', version=1), 303)
        self.assertEqual(self.order(114)['status'], 'approved')
        with sqlite3.connect(self.db) as db:
            kinds = [r[0] for r in db.execute('SELECT kind FROM events WHERE order_id=114 ORDER BY id')]
            versions = list(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=114 ORDER BY version'))
        self.assertEqual(kinds, ['created', 'submitted', 'department_approved'])
        self.assertEqual(versions, [(0, 2_300_000), (1, 2_300_000)])

    def test_phase2_replay_and_restart_keep_locked_threshold(self):
        self.make_app()
        oid = self.create(2_300_000)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='s1'), 303)
        before = self.order(oid), self.snapshot()
        self.at = MAY + timedelta(days=200)
        self.make_app()
        self.assertEqual(self.post('lin', oid, 'submit', op_id='s1'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_500_000)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='s1', version=2), 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)

    def test_cancel_still_works_under_phase2(self):
        self.make_app()
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='暂缓', version=1), 303)
        order = self.order(oid)
        self.assertEqual((order['status'], order['threshold_cents']), ('cancelled', 2_500_000))
        self.assertEqual(order['audit'][-1]['kind'], 'cancelled')
        self.assertEqual(order['audit'][-1]['reason'], '暂缓')
        self.assertEqual(self.post('chen', oid, 'approve'), 403)


if __name__ == '__main__':
    unittest.main()

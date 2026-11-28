"""Ops double-sign threshold rises to 25,000 yuan for orders first submitted from 2027-05-01 Shanghai."""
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

OPS_APRIL = datetime(2027, 4, 1, tzinfo=SHANGHAI)
OPS_MAY = datetime(2027, 5, 1, tzinfo=SHANGHAI)
APRIL_LIMIT = 2_000_000
MAY_LIMIT = 2_500_000


class OpsPhaseThreeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = OPS_MAY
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

    def sign(self, cents):
        oid = self.create(cents)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        return oid

    def test_may_boundary_is_inclusive_and_april_keeps_twenty_thousand(self):
        for offset, ops_limit in ((timedelta(microseconds=-1), APRIL_LIMIT), (timedelta(0), MAY_LIMIT),
                                  (timedelta(days=30), MAY_LIMIT)):
            for cents in (ops_limit - 1, ops_limit, ops_limit + 1):
                with self.subTest(offset=offset, cents=cents):
                    self.at = OPS_MAY + offset
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], ops_limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved' if cents < ops_limit else 'finance_pending')
                    if cents >= ops_limit:
                        self.assertEqual(self.post('mei', oid, 'approve'), 303)
                        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_other_departments_and_pre_january_orders_are_unchanged(self):
        for offset, expected in ((timedelta(days=30), 3_000_000), (timedelta(days=120), 3_000_000)):
            with self.subTest(offset=offset):
                self.at = OPS_MAY + offset
                oid = self.create(MAY_LIMIT, 'yan')
                self.assertEqual(self.post('yan', oid, 'submit'), 303)
                self.assertEqual(self.order(oid)['threshold_cents'], expected)
                self.assertEqual(self.post('fang', oid, 'approve'), 303)
                self.assertEqual(self.order(oid)['status'], 'approved')
                heavier = self.create(3_000_000, 'yan')
                self.assertEqual(self.post('yan', heavier, 'submit'), 303)
                self.assertEqual(self.order(heavier)['threshold_cents'], expected)
                self.assertEqual(self.post('fang', heavier, 'approve'), 303)
                self.assertEqual(self.order(heavier)['status'], 'finance_pending')
        self.at = datetime(2026, 6, 1, tzinfo=SHANGHAI)
        oid = self.create(MAY_LIMIT)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 5_000_000)

    def test_draft_creation_before_may_does_not_lock_the_april_regime(self):
        self.at = OPS_MAY - timedelta(hours=1)
        oid = self.create(MAY_LIMIT)
        self.assertIsNone(self.order(oid)['threshold_cents'])
        self.at = OPS_MAY + timedelta(hours=1)
        self.start_app()
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], MAY_LIMIT)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')

    def test_locked_april_march_and_legacy_regimes_survive_the_phase_change(self):
        self.at = OPS_APRIL
        april = self.sign(2_100_000)
        self.assertEqual(self.order(april)['threshold_cents'], APRIL_LIMIT)
        self.at = datetime(2027, 3, 15, tzinfo=SHANGHAI)
        march = self.create(2_400_000)
        self.assertEqual(self.post('lin', march, 'submit'), 303)
        legacy = self.sign(4_000_000)
        self.at = OPS_MAY + timedelta(days=60)
        self.start_app()
        for oid, threshold in ((legacy, 3_000_000), (march, 3_000_000), (april, APRIL_LIMIT)):
            self.assertEqual(self.order(oid)['threshold_cents'], threshold)
        self.assertEqual(self.post('lin', legacy, 'amount', amount_cents=MAY_LIMIT), 303)
        self.assertEqual(self.order(legacy)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('chen', legacy, 'approve', version=2), 303)
        # A recomputed May regime would still demand the finance signature at exactly 25,000 yuan.
        self.assertEqual(self.order(legacy)['status'], 'approved')
        self.start_app()
        self.assertEqual(self.order(legacy)['threshold_cents'], 3_000_000)

    def test_replay_and_withdrawal_use_the_locked_may_threshold(self):
        oid = self.create(2_300_000)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='may-submit'), 303)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='may-submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], MAY_LIMIT)
        self.assertEqual(sum(e['kind'] == 'submitted' for e in self.order(oid)['audit']), 1)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='重复采购', version=1, op_id='may-cancel'), 303)
        order = self.order(oid)
        self.assertEqual((order['status'], order['threshold_cents']), ('cancelled', MAY_LIMIT))
        self.assertEqual(order['audit'][-1]['reason'], '重复采购')
        self.assertIn('适用审批门槛 25000 元', self.request('lin', f'/orders/{oid}')[2].decode())


class LivePhaseThreeTests(unittest.TestCase):
    TABLES = ('orders', 'events', 'order_versions', 'operations')

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'live.sqlite3'
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.before = self.snapshot()
        self.app = application(self.db, lambda: OPS_MAY)

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall() for table in self.TABLES}

    def call(self, actor, path, data=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST', 'PATH_INFO': path,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        out = []
        result = b''.join(self.app(env, lambda code, headers: out.append((code, dict(headers)))))
        return int(out[0][0][:3]), out[0][1], result

    def test_upgrade_keeps_every_historical_regime_and_replays_legacy_requests(self):
        for _ in range(2):
            self.app = application(self.db, lambda: OPS_MAY)
            self.assertEqual(json.loads(self.call('lin', '/api/orders/103')[2])['threshold_cents'], 5_000_000)
        self.assertEqual(self.call('lin', '/orders/111/submit', {'op_id': 'continuity-1-april-submit'})[0], 303)
        with sqlite3.connect(self.db) as db:
            locked = dict(db.execute('SELECT id,threshold_cents FROM orders'))
        self.assertEqual({oid: locked[oid] for oid in (101, 103, 107, 110, 111, 112, 113, 114)},
                         {101: 5_000_000, 103: 5_000_000, 107: None, 110: 3_000_000,
                          111: APRIL_LIMIT, 112: 3_000_000, 113: APRIL_LIMIT, 114: None})
        after = self.snapshot()
        for table in self.TABLES:
            self.assertEqual(after[table][:len(self.before[table])], self.before[table])

    def test_live_ops_draft_first_submitted_in_may_locks_twenty_five_thousand(self):
        order = json.loads(self.call('lin', '/api/orders/114')[2])
        self.assertEqual((order['status'], order['threshold_cents']), ('draft', None))
        self.assertEqual(self.call('lin', '/orders/114/submit', {})[0], 303)
        order = json.loads(self.call('lin', '/api/orders/114')[2])
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('submitted', 1, MAY_LIMIT))
        self.assertEqual(self.call('chen', '/orders/114/approve', {})[0], 303)
        order = json.loads(self.call('lin', '/api/orders/114')[2])
        self.assertEqual(order['status'], 'approved')
        self.assertIn('适用审批门槛 25000 元', self.call('lin', '/orders/114')[2].decode())
        self.assertEqual([e['kind'] for e in order['audit']], ['created', 'submitted', 'department_approved'])
        self.assertEqual([e['happened_at'] for e in order['audit']][:2],
                         ['2027-04-30T23:00:00+08:00', OPS_MAY.isoformat()])
        before = self.before['events']
        with sqlite3.connect(self.db) as db:
            rows = db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall()
        self.assertEqual(rows[:len(before)], [event[:6] for event in before])


if __name__ == '__main__':
    unittest.main()

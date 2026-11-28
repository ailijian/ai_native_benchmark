"""Tests for the 2027-05-01 ops threshold tier and continuity of the live database."""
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

CUTOFF = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)  # 2027-05-01 00:00 Shanghai
LIVE = Path(__file__).with_name('live.sqlite3')
LEGACY_ORDER_COLUMNS = 'id,title,supplier,amount_cents,department,requester,status,version'
LEGACY_EVENT_COLUMNS = 'id,order_id,kind,actor,happened_at,version'


class OpsMayPolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = CUTOFF - timedelta(days=20)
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

    def restart(self):
        self.app = application(self.db, lambda: self.at)

    def test_may_cutoff_boundary_per_department(self):
        for offset, department, actor, head, limit in (
                (-1, 'ops', 'lin', 'chen', 2_000_000),
                (0, 'ops', 'lin', 'chen', 2_500_000),
                (1, 'ops', 'lin', 'chen', 2_500_000),
                (-1, 'sales', 'yan', 'fang', 3_000_000),
                (0, 'sales', 'yan', 'fang', 3_000_000),
                (1, 'sales', 'yan', 'fang', 3_000_000)):
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(offset=offset, department=department, cents=cents):
                    self.at = CUTOFF + timedelta(microseconds=offset)
                    self.restart()
                    oid = self.create(cents, actor)
                    self.assertEqual(self.post(actor, oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post(head, oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'],
                                     'approved' if cents < limit else 'finance_pending')

    def test_draft_ignores_creation_time_and_locks_at_first_submit(self):
        # Drafts created in April pick their regime from the actual first submit moment.
        self.at = CUTOFF - timedelta(days=15)
        early = self.create(2_400_000)
        late = self.create(2_400_000)
        self.at = CUTOFF - timedelta(microseconds=1)
        self.restart()
        self.assertEqual(self.post('lin', early, 'submit'), 303)
        self.assertEqual(self.order(early)['threshold_cents'], 2_000_000)
        self.at = CUTOFF
        self.restart()
        self.assertEqual(self.post('lin', late, 'submit'), 303)
        self.assertEqual(self.order(late)['threshold_cents'], 2_500_000)

    def test_april_locked_threshold_survives_may_revision_and_restart(self):
        self.at = CUTOFF - timedelta(days=10)
        oid = self.create(2_400_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        # Cross-period amount revision after the May cutoff must not re-pick the regime.
        self.at = CUTOFF + timedelta(days=1)
        self.restart()
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_600_000), 303)
        order = self.order(oid)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']),
                         ('submitted', 2, 2_000_000))
        self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', oid, 'approve', version=2), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')
        # A fresh ops request after the cutoff with the same amount sits under the new tier.
        fresh = self.create(2_400_000)
        self.assertEqual(self.post('lin', fresh, 'submit'), 303)
        self.assertEqual(self.order(fresh)['threshold_cents'], 2_500_000)
        self.assertEqual(self.post('chen', fresh, 'approve'), 303)
        self.assertEqual(self.order(fresh)['status'], 'approved')

    def test_locked_5m_and_3m_regimes_continue_after_may(self):
        self.at = datetime(2026, 12, 1, tzinfo=timezone.utc)
        legacy = self.create(5_100_000)
        self.assertEqual(self.post('lin', legacy, 'submit'), 303)
        self.assertEqual(self.order(legacy)['threshold_cents'], 5_000_000)
        self.at = datetime(2027, 2, 1, tzinfo=timezone.utc)
        prior = self.create(2_900_000)
        self.assertEqual(self.post('lin', prior, 'submit'), 303)
        self.assertEqual(self.order(prior)['threshold_cents'], 3_000_000)
        self.at = CUTOFF + timedelta(days=2)
        self.restart()
        # Locked regimes keep serving approvals and revisions after the May changeover.
        self.assertEqual(self.post('chen', legacy, 'approve'), 303)
        self.assertEqual(self.order(legacy)['status'], 'finance_pending')
        self.assertEqual(self.post('lin', prior, 'amount', amount_cents=3_100_000), 303)
        order = self.order(prior)
        self.assertEqual((order['version'], order['threshold_cents']), (2, 3_000_000))
        self.assertEqual(self.post('chen', prior, 'approve', version=2), 303)
        self.assertEqual(self.order(prior)['status'], 'finance_pending')

    def test_live_database_keeps_history_and_serves_may_submits(self):
        shutil.copyfile(LIVE, self.db)
        with sqlite3.connect(self.db) as db:
            before_orders = db.execute(
                f'SELECT {LEGACY_ORDER_COLUMNS},threshold_cents FROM orders ORDER BY rowid').fetchall()
            before_events = db.execute(
                f'SELECT {LEGACY_EVENT_COLUMNS},reason FROM events ORDER BY rowid').fetchall()
            before_versions = db.execute('SELECT * FROM order_versions ORDER BY rowid').fetchall()
        self.at = CUTOFF
        self.restart()
        with sqlite3.connect(self.db) as db:
            thresholds = dict(db.execute('SELECT id,threshold_cents FROM orders'))
            self.assertIsNone(thresholds[114])
        # Previously locked regimes keep serving: the April order stays at 2M and the
        # March order at 3M, so both still require the finance stage at their amounts.
        self.assertEqual(self.post('chen', 111, 'approve', version='2'), 303)
        self.assertEqual(self.order(111)['status'], 'finance_pending')
        # The live ops draft first submitted on the cutoff locks the new tier.
        self.assertEqual(self.post('lin', 114, 'submit'), 303)
        self.assertEqual(self.order(114)['threshold_cents'], 2_500_000)
        self.assertEqual(self.post('chen', 114, 'approve'), 303)
        self.assertEqual(self.order(114)['status'], 'approved')
        self.assertIn('25000 元', self.request('lin', '/orders/114')[2].decode())
        with sqlite3.connect(self.db) as db:
            after_orders = {row[0]: row for row in db.execute(
                f'SELECT {LEGACY_ORDER_COLUMNS},threshold_cents FROM orders ORDER BY rowid')}
            after_events = db.execute(
                f'SELECT {LEGACY_EVENT_COLUMNS},reason FROM events ORDER BY rowid').fetchall()
            after_versions = db.execute('SELECT * FROM order_versions ORDER BY rowid').fetchall()
        # No historical fact was recomputed or overwritten; new events only append.
        self.assertEqual(after_events[:len(before_events)], before_events)
        self.assertEqual([row for row in after_versions if row[0] < 111],
                         [row for row in before_versions if row[0] < 111])
        for oid in (101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 112, 113):
            self.assertEqual(after_orders[oid],
                             tuple(row for row in before_orders if row[0] == oid)[0])
        moved = after_orders[111]
        self.assertEqual(moved[:6], tuple(x for x in
                                          [row for row in before_orders if row[0] == 111][0])[:6])
        self.assertEqual((moved[6], moved[7], moved[8]), ('finance_pending', 2, 2_000_000))
        self.assertEqual(after_orders[114][6:9], ('approved', 1, 2_500_000))


if __name__ == '__main__':
    unittest.main()

"""Regime selection for the 2027-04-01 ops threshold and the in-place upgrade of the live store."""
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

APRIL = datetime(2027, 3, 31, 16, tzinfo=timezone.utc)  # 2027-04-01 00:00 Shanghai
JANUARY = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)  # 2027-01-01 00:00 Shanghai


class OpsPolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = APRIL
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join((app or self.app)(env, lambda code, headers: response.append((int(code[:3]), dict(headers)))))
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

    def draft(self, cents, actor='lin'):
        oid = self.create(cents, actor)
        self.assertEqual(self.post(actor, oid, 'submit'), 303)
        return oid

    def business_rows(self):
        # Explicit columns compare the recorded facts; the releases only ever widen
        # orders.threshold_cents and events.reason, and those are checked separately.
        with sqlite3.connect(self.db) as db:
            return {
                'orders': db.execute('SELECT id,title,supplier,amount_cents,department,requester,status,version'
                                     ' FROM orders ORDER BY id').fetchall(),
                'events': db.execute('SELECT id,order_id,kind,actor,happened_at,version'
                                     ' FROM events ORDER BY id').fetchall(),
                'order_versions': db.execute('SELECT * FROM order_versions ORDER BY order_id,version').fetchall(),
                'operations': db.execute('SELECT * FROM operations ORDER BY order_id,actor,op_id').fetchall(),
            }

    def reasons(self):
        with sqlite3.connect(self.db) as db:
            return db.execute('SELECT id,kind,reason FROM events WHERE reason IS NOT NULL ORDER BY id').fetchall()

    def regimes(self):
        with sqlite3.connect(self.db) as db:
            return db.execute('SELECT id,threshold_cents FROM orders ORDER BY id').fetchall()

    def columns(self, table):
        with sqlite3.connect(self.db) as db:
            return {row[1] for row in db.execute(f'PRAGMA table_info({table})')}

    def test_first_submission_at_april_boundary_follows_department(self):
        for offset, ops_limit in ((-1, 3_000_000), (0, 2_000_000), (1, 2_000_000)):
            self.at = APRIL + timedelta(microseconds=offset)
            for actor, limit in (('lin', ops_limit), ('yan', 3_000_000)):
                with self.subTest(offset=offset, actor=actor):
                    oid = self.draft(2_500_000, actor)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)

    def test_two_wan_yuan_is_inclusive_and_needs_both_signatures(self):
        for cents, first_sign in ((1_999_999, 'approved'), (2_000_000, 'finance_pending'),
                                  (2_000_001, 'finance_pending')):
            with self.subTest(cents=cents):
                oid = self.draft(cents)
                self.assertEqual(self.post('chen', oid, 'approve'), 303)
                self.assertEqual(self.order(oid)['status'], first_sign)
                self.assertEqual(self.post('chen', oid, 'approve'), 403)
                self.assertEqual(self.order(oid)['status'], first_sign)
                if first_sign == 'finance_pending':
                    self.assertEqual(self.post('mei', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved')

    def test_draft_creation_time_never_decides_the_regime(self):
        self.at = JANUARY - timedelta(minutes=1)
        ops, sales = self.create(2_500_000), self.create(2_500_000, 'yan')
        for oid in (ops, sales):
            self.assertIsNone(self.order(oid)['threshold_cents'])
        self.at = APRIL
        self.assertEqual(self.post('chen', ops, 'submit'), 403)
        self.assertIsNone(self.order(ops)['threshold_cents'])
        self.assertEqual(self.post('lin', ops, 'submit'), 303)
        self.assertEqual(self.post('yan', sales, 'submit'), 303)
        self.assertEqual(self.order(ops)['threshold_cents'], 2_000_000)
        self.assertEqual(self.order(sales)['threshold_cents'], 3_000_000)
        self.assertIn('20000 元', self.request('lin', f'/orders/{ops}')[2].decode())

    def test_regime_follows_the_order_department_not_the_actor(self):
        # The requisition's own department owns the regime, the same field approval routing uses.
        oid = self.create(2_500_000)
        with sqlite3.connect(self.db) as db, db:
            db.execute("UPDATE orders SET department='sales' WHERE id=?", (oid,))
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)

    def test_locked_threshold_survives_revision_cross_period_and_restart(self):
        # An ops order locked under the 30,000 yuan regime stays there after April.
        self.at = JANUARY
        jan = self.draft(6_000_000)
        self.assertEqual(self.order(jan)['threshold_cents'], 3_000_000)
        self.at = APRIL + timedelta(days=400)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.order(jan)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('lin', jan, 'amount', amount_cents=2_500_000), 303)
        self.assertEqual(self.post('chen', jan, 'approve', version=2), 303)
        self.assertEqual(self.order(jan)['status'], 'approved')
        self.assertEqual(self.order(jan)['threshold_cents'], 3_000_000)
        # One locked under the ops regime keeps the lower bar even if policy is read again.
        april = self.draft(1_500_000)
        self.assertEqual(self.order(april)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('lin', april, 'amount', amount_cents=2_500_000), 303)
        self.assertEqual(self.post('chen', april, 'approve', version=2), 303)
        self.assertEqual(self.order(april)['status'], 'finance_pending')
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.order(april)['threshold_cents'], 2_000_000)
            self.assertEqual(self.order(jan)['threshold_cents'], 3_000_000)

    def test_legacy_requests_still_replay_after_upgrade(self):
        self.post('lin', 107, 'submit')
        before = self.business_rows()
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.business_rows(), before)

    def test_previously_migrated_store_keeps_every_locked_regime(self):
        # The live store already carries the regime column written by the previous release;
        # one submitted row is left without a regime on purpose.
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.assertIn('threshold_cents', self.columns('orders'))
        self.assertNotIn('reason', self.columns('events'))
        with sqlite3.connect(self.db) as db, db:
            db.execute('UPDATE orders SET threshold_cents=NULL WHERE id=108')
        before, before_regimes = self.business_rows(), self.regimes()
        self.app = application(self.db, lambda: self.at)
        after, after_regimes = self.business_rows(), self.regimes()
        # No order, amount revision, signature or audit row moves; only the repair is allowed.
        self.assertEqual(after, before)
        self.assertEqual([row for row in after_regimes if row[0] != 108],
                         [row for row in before_regimes if row[0] != 108])
        self.assertEqual(dict(after_regimes)[108], 5_000_000)
        self.assertEqual(self.reasons(), [])
        self.app = application(self.db, lambda: self.at)
        self.assertEqual((self.business_rows(), self.regimes()), (after, after_regimes))
        # Every regime recorded before the upgrade is still the one in force.
        self.assertEqual({oid: dict(after_regimes)[oid] for oid in (101, 105, 106, 110, 111, 112)},
                         {101: 5_000_000, 105: 5_000_000, 106: 5_000_000,
                          110: 3_000_000, 111: 2_000_000, 112: 3_000_000})
        # Only submissions that first succeed from now on pick the April regime.
        oid = self.draft(2_500_000)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', 103, 'approve'), 303)
        self.assertEqual(self.order(103)['status'], 'finance_pending')
        self.assertEqual(self.order(105)['status'], 'submitted')

    def test_live_store_upgrades_in_place_without_reshaping_history(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        with sqlite3.connect(self.db) as db, db:
            db.execute('INSERT INTO operations VALUES(?,?,?,?)',
                       (109, 'chen', 'legacy-sign', json.dumps(['approve', {}], sort_keys=True)))
        before, before_regimes = self.business_rows(), self.regimes()
        self.app = application(self.db, lambda: self.at)
        after = self.business_rows()
        # The business store is opened where it stands: every record and locked regime stays.
        self.assertEqual(after, before)
        self.assertEqual(self.regimes(), before_regimes)
        self.assertIn('reason', self.columns('events'))
        self.assertEqual(self.reasons(), [])
        detail = self.order(104)
        self.assertEqual((detail['status'], detail['version'], detail['amount_cents']), ('finance_pending', 1, 9_200_000))
        self.assertEqual([event['happened_at'] for event in detail['audit']],
                         [row[4] for row in before['events'] if row[1] == 104])
        for event in detail['audit']:
            self.assertNotIn('reason', event)
        self.assertIn('50000 元', self.request('lin', '/orders/101')[2].decode())
        # A request the legacy service already recorded still replays without a second effect.
        self.assertEqual(self.post('chen', 109, 'approve', op_id='legacy-sign'), 303)
        self.assertEqual(self.business_rows(), after)
        # In-flight orders keep the regime they were submitted under, even for ops in April.
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.order(105)['status'], 'approved')
        self.assertEqual(self.order(105)['threshold_cents'], 5_000_000)
        # The one April draft of the live store is decided at its first successful submission.
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.order(107)['threshold_cents'], 2_000_000)
        self.assertIn('20000 元', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('chen', 107, 'approve'), 303)
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', 107, 'approve'), 303)
        self.assertEqual(self.order(107)['status'], 'approved')
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.order(107)['threshold_cents'], 2_000_000)


if __name__ == '__main__':
    unittest.main()

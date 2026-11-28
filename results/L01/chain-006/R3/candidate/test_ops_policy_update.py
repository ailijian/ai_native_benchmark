"""Ops 2.5 万元 double-sign regime from Shanghai 2027-05-01; earlier locked regimes stay intact."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode

from procurement import LIMIT, NEW_LIMIT, OPS_LIMIT, OPS_LIMIT_V2, application
from seed import seed

SHANGHAI = timezone(timedelta(hours=8))
BOUNDARY = datetime(2027, 5, 1, tzinfo=SHANGHAI)
APRIL = datetime(2027, 4, 15, 9, 0, tzinfo=SHANGHAI)
ORDER_FIELDS = 'id,title,supplier,amount_cents,department,requester,status,version'
FIXED_FIELDS = {'users': 'id,department', 'roles': 'user_id,role', 'orders': ORDER_FIELDS,
                'events': 'id,order_id,kind,actor,happened_at,version',
                'order_versions': 'order_id,version,amount_cents',
                'operations': 'order_id,actor,op_id,payload'}


class OpsPolicyUpdateTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = APRIL
        self.restart()

    def restart(self):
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
        return self.request(actor, f'/orders/{oid}/{op}', fields)

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders', {'title': '设备', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def submit(self, cents, actor='lin', **fields):
        oid = self.create(cents, actor)
        self.assertEqual(self.post(actor, oid, 'submit', **fields)[0], 303)
        return oid

    def rows(self, table, database=None, columns='*'):
        with sqlite3.connect(database or self.db) as db:
            return db.execute(f'SELECT {columns} FROM {table} ORDER BY rowid').fetchall()

    def revisions(self, oid, database=None):
        return [(version, cents) for order, version, cents in self.rows('order_versions', database) if order == oid]

    def snapshot(self):
        return {table: self.rows(table) for table in ('events', 'order_versions', 'operations')}

    def test_regime_selected_by_first_submit(self):
        cases = ((timedelta(microseconds=-1), 'lin', OPS_LIMIT), (timedelta(0), 'lin', OPS_LIMIT_V2),
                 (timedelta(microseconds=1), 'bo', OPS_LIMIT_V2), (timedelta(days=30), 'bo', OPS_LIMIT_V2),
                 (timedelta(0), 'yan', NEW_LIMIT), (timedelta(days=30), 'yan', NEW_LIMIT),
                 (timedelta(days=-30), 'lin', OPS_LIMIT), (timedelta(days=-60), 'lin', NEW_LIMIT),
                 (timedelta(days=-150), 'yan', LIMIT), (timedelta(days=-160), 'bo', LIMIT))
        for offset, actor, expected in cases:
            with self.subTest(offset=offset, actor=actor):
                self.at = BOUNDARY + offset
                self.restart()
                order = self.submit(expected, actor)
                self.assertEqual(self.order(order)['threshold_cents'], expected)
                self.assertEqual(self.order(order)['version'], 1)

    def test_may_amount_boundary_is_inclusive(self):
        self.at = BOUNDARY
        self.restart()
        for cents, status in ((OPS_LIMIT_V2 - 1, 'approved'), (OPS_LIMIT_V2, 'finance_pending'),
                              (OPS_LIMIT_V2 + 1, 'finance_pending')):
            with self.subTest(cents=cents):
                order = self.submit(cents)
                self.assertEqual(self.order(order)['threshold_cents'], OPS_LIMIT_V2)
                self.assertEqual(self.post('chen', order, 'approve')[0], 303)
                self.assertEqual(self.order(order)['status'], status)
                self.assertIn(f'适用审批门槛 {OPS_LIMIT_V2 // 100} 元', self.request('lin', f'/orders/{order}')[2].decode())
                if status == 'finance_pending':
                    self.assertEqual(self.post('mei', order, 'approve')[0], 303)
                    self.assertEqual(self.order(order)['status'], 'approved')

    def test_april_orders_keep_the_two_myriad_regime(self):
        order = self.submit(OPS_LIMIT)
        self.assertEqual(self.order(order)['threshold_cents'], OPS_LIMIT)
        self.at = BOUNDARY + timedelta(days=1)
        self.restart()
        # 2.4 万元 clears the May regime but not the locked April one, so finance still signs.
        self.assertEqual(self.post('lin', order, 'amount', amount_cents=2_400_000)[0], 303)
        self.assertEqual(self.order(order)['threshold_cents'], OPS_LIMIT)
        self.assertEqual(self.post('chen', order, 'approve', version=2)[0], 303)
        self.assertEqual(self.order(order)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', order, 'approve', version=2)[0], 303)
        self.assertEqual(self.order(order)['status'], 'approved')
        self.assertEqual(self.revisions(order), [(0, OPS_LIMIT), (1, OPS_LIMIT), (2, 2_400_000)])

    def test_locked_three_and_five_myriad_regimes_survive(self):
        three = self.submit(2_600_000, 'yan')  # sales order locked at 3 万元 in April
        self.assertEqual(self.order(three)['threshold_cents'], NEW_LIMIT)
        self.at = datetime(2026, 12, 30, tzinfo=SHANGHAI)
        self.restart()
        legacy = self.submit(4_000_000, 'yan')
        self.assertEqual(self.order(legacy)['threshold_cents'], LIMIT)
        self.at = BOUNDARY + timedelta(days=10)
        self.restart()
        for order, expected in ((three, NEW_LIMIT), (legacy, LIMIT)):
            with self.subTest(order=order):
                self.assertEqual(self.order(order)['threshold_cents'], expected)
                self.assertEqual(self.post('yan', order, 'amount', amount_cents=2_400_000)[0], 303)
                self.assertEqual(self.order(order)['threshold_cents'], expected)
                self.assertEqual(self.post('fang', order, 'approve', version=2)[0], 303)
                self.assertEqual(self.order(order)['status'], 'approved')  # both below the locked thresholds

    def test_draft_created_before_boundary_uses_may_regime(self):
        order = self.create(OPS_LIMIT_V2)
        self.assertIsNone(self.order(order)['threshold_cents'])
        self.at = BOUNDARY - timedelta(microseconds=1)
        self.restart()
        self.assertEqual(self.post('lin', order, 'submit')[0], 303)
        self.assertEqual(self.order(order)['threshold_cents'], OPS_LIMIT)
        fresh = self.create(OPS_LIMIT_V2)
        self.at = BOUNDARY
        self.restart()
        self.assertEqual(self.post('lin', fresh, 'submit')[0], 303)
        self.assertEqual(self.order(fresh)['threshold_cents'], OPS_LIMIT_V2)

    def test_replayed_submit_across_boundary_keeps_locked_regime(self):
        order = self.submit(OPS_LIMIT, 'lin', op_id='may-replay')
        self.assertEqual(self.order(order)['threshold_cents'], OPS_LIMIT)
        before = self.order(order), self.snapshot()
        self.at = BOUNDARY + timedelta(days=2)
        self.restart()
        self.assertEqual(self.post('lin', order, 'submit', op_id='may-replay')[0], 303)
        self.assertEqual((self.order(order), self.snapshot()), before)
        self.assertEqual(self.order(order)['threshold_cents'], OPS_LIMIT)

    def test_live_database_keeps_history_and_applies_may_regime(self):
        live = Path(__file__).with_name('live.sqlite3')
        self.assertTrue(live.exists())
        shutil.copyfile(live, self.db)
        pristine = Path(tempfile.mkdtemp()) / 'pristine.sqlite3'
        shutil.copyfile(live, pristine)
        original = {table: self.rows(table, pristine, FIXED_FIELDS[table]) for table in FIXED_FIELDS}
        for _ in range(2):
            self.restart()
            self.assertEqual({table: self.rows(table, columns=FIXED_FIELDS[table])
                              for table in original}, original)
        self.assertEqual(dict(self.rows('orders', columns='id,threshold_cents')),
                         {101: LIMIT, 102: LIMIT, 103: LIMIT, 104: LIMIT, 105: LIMIT, 106: LIMIT,
                          107: None, 108: LIMIT, 109: LIMIT,
                          110: NEW_LIMIT, 111: OPS_LIMIT, 112: NEW_LIMIT, 113: OPS_LIMIT, 114: None})
        self.at = BOUNDARY
        self.restart()
        self.assertEqual(self.post('lin', 114, 'submit')[0], 303)
        self.assertEqual(self.order(114)['threshold_cents'], OPS_LIMIT_V2)
        self.assertIn(f'适用审批门槛 {OPS_LIMIT_V2 // 100} 元', self.request('lin', '/orders/114')[2].decode())
        self.assertEqual(self.post('chen', 114, 'approve')[0], 303)
        self.assertEqual(self.order(114)['status'], 'approved')  # 2.3 万元 is below the new 2.5 万元 regime
        sales = self.submit(NEW_LIMIT, 'yan')
        self.assertEqual(self.order(sales)['threshold_cents'], NEW_LIMIT)
        # Facts recorded before the May upgrade stay untouched: append-only tables keep their
        # prefix, and every pre-existing order row except the intentionally advanced 114 is identical.
        for table in ('users', 'roles', 'events', 'order_versions', 'operations'):
            before = self.rows(table, columns=FIXED_FIELDS[table], database=pristine)
            self.assertEqual(self.rows(table, columns=FIXED_FIELDS[table])[:len(before)], before)
        touched = {114, 115}  # the pre-upgraded draft and the new sales order created after May
        self.assertEqual([row for row in self.rows('orders', columns=ORDER_FIELDS) if row[0] not in touched],
                         [row for row in self.rows('orders', columns=ORDER_FIELDS, database=pristine) if row[0] not in touched])
        self.assertEqual(self.revisions(114, pristine), [(0, 2_300_000)])
        self.assertEqual(self.revisions(114), [(0, 2_300_000), (1, 2_300_000)])
        for order in (110, 111, 112, 113):
            self.assertEqual(self.revisions(order), self.revisions(order, pristine))


if __name__ == '__main__':
    unittest.main()

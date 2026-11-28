"""Ops 2 万元 double-sign regime from Shanghai 2027-04-01, locked per order at first submit."""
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
BOUNDARY = datetime(2027, 4, 1, tzinfo=SHANGHAI)
ORDER_FIELDS = 'id,title,supplier,amount_cents,department,requester,status,version'
# Fixed column lists so that additive migrations (orders.threshold_cents, events.reason)
# cannot mask changes to the preserved business facts.
FIXED_FIELDS = {'users': 'id,department', 'roles': 'user_id,role', 'orders': ORDER_FIELDS,
                'events': 'id,order_id,kind,actor,happened_at,version',
                'order_versions': 'order_id,version,amount_cents',
                'operations': 'order_id,actor,op_id,payload'}


class DepartmentPolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = BOUNDARY - timedelta(microseconds=1)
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
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders', {'title': '设备', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def submit(self, cents, actor='lin', **fields):
        oid = self.create(cents, actor)
        self.assertEqual(self.post(actor, oid, 'submit', **fields), 303)
        return oid

    def rows(self, table, database=None, columns='*'):
        with sqlite3.connect(database or self.db) as db:
            return db.execute(f'SELECT {columns} FROM {table} ORDER BY rowid').fetchall()

    def revisions(self, oid, database=None):
        return [(version, cents) for order, version, cents in self.rows('order_versions', database) if order == oid]

    def snapshot(self):
        return {table: self.rows(table) for table in ('events', 'order_versions', 'operations')}

    def test_regime_selected_by_first_submit(self):
        cases = ((timedelta(microseconds=-1), 'lin', NEW_LIMIT), (timedelta(0), 'lin', OPS_LIMIT),
                 (timedelta(microseconds=1), 'lin', OPS_LIMIT), (timedelta(days=1), 'bo', OPS_LIMIT),
                 (timedelta(days=200), 'bo', OPS_LIMIT_V2), (timedelta(0), 'yan', NEW_LIMIT),
                 (timedelta(days=200), 'yan', NEW_LIMIT), (timedelta(days=-90), 'lin', NEW_LIMIT),
                 (timedelta(days=-95), 'lin', LIMIT), (timedelta(days=-200), 'yan', LIMIT))
        for offset, actor, expected in cases:
            with self.subTest(offset=offset, actor=actor):
                self.at = BOUNDARY + offset
                self.restart()
                order = self.submit(OPS_LIMIT, actor)
                self.assertEqual(self.order(order)['threshold_cents'], expected)
                self.assertEqual(self.order(order)['version'], 1)

    def test_ops_amount_boundary_is_inclusive(self):
        self.at = BOUNDARY
        self.restart()
        for cents, status in ((OPS_LIMIT - 1, 'approved'), (OPS_LIMIT, 'finance_pending'), (OPS_LIMIT + 1, 'finance_pending')):
            with self.subTest(cents=cents):
                order = self.submit(cents)
                self.assertEqual(self.order(order)['threshold_cents'], OPS_LIMIT)
                self.assertEqual(self.post('chen', order, 'approve'), 303)
                self.assertEqual(self.order(order)['status'], status)
                self.assertIn(f'适用审批门槛 {OPS_LIMIT // 100} 元', self.request('lin', f'/orders/{order}')[2].decode())
                if status == 'finance_pending':
                    self.assertEqual(self.post('mei', order, 'approve'), 303)
                    self.assertEqual(self.order(order)['status'], 'approved')

    def test_locked_threshold_survives_revision_and_restart(self):
        order = self.submit(4_000_000)  # ops order submitted shortly before the boundary
        self.assertEqual(self.order(order)['threshold_cents'], NEW_LIMIT)
        self.at = BOUNDARY + timedelta(days=10)
        self.restart()
        self.assertEqual(self.post('lin', order, 'amount', amount_cents=2_500_000), 303)
        self.assertEqual(self.order(order)['threshold_cents'], NEW_LIMIT)
        self.assertEqual(self.post('chen', order, 'approve', version=2), 303)
        self.assertEqual(self.order(order)['status'], 'approved')  # 2.5 万元 still below the locked 3 万元 regime
        self.assertEqual(self.revisions(order), [(0, 4_000_000), (1, 4_000_000), (2, 2_500_000)])

    def test_in_flight_and_legacy_orders_keep_original_regime(self):
        in_flight = self.submit(2_500_000)  # would need a second signature under the ops regime
        self.at = BOUNDARY + timedelta(days=1)
        self.restart()
        for order, status in ((in_flight, 'approved'), (105, 'approved'), (106, 'approved'), (103, 'finance_pending')):
            with self.subTest(order=order):
                self.assertEqual(self.post('chen', order, 'approve'), 303)
                self.assertEqual(self.order(order)['status'], status)
        for order in (in_flight, 105, 106):
            self.assertEqual(self.order(order)['threshold_cents'], NEW_LIMIT if order == in_flight else LIMIT)
        self.assertEqual(self.post('mei', 103, 'approve'), 303)
        self.assertEqual(self.order(103)['status'], 'approved')

    def test_draft_creation_time_does_not_select_regime(self):
        order = self.create(2_500_000)
        self.assertIsNone(self.order(order)['threshold_cents'])
        self.assertIn('门槛将在首次成功提交时确定', self.request('lin', f'/orders/{order}')[2].decode())
        self.at = BOUNDARY
        self.restart()
        self.assertEqual(self.post('lin', order, 'submit'), 303)
        self.assertEqual(self.order(order)['threshold_cents'], OPS_LIMIT)

    def test_failed_and_replayed_submit_keep_locked_regime(self):
        order = self.create(2_500_000, 'yan')  # a sales order is not submitted by an ops head
        self.assertEqual(self.post('chen', order, 'submit'), 403)
        self.assertIsNone(self.order(order)['threshold_cents'])
        self.assertEqual(self.post('yan', order, 'submit', op_id='s1'), 303)
        self.assertEqual(self.order(order)['threshold_cents'], NEW_LIMIT)
        before = self.order(order), self.snapshot()
        self.at = BOUNDARY + timedelta(days=30)
        self.restart()
        self.assertEqual(self.post('yan', order, 'submit', op_id='s1'), 303)
        self.assertEqual(self.post('yan', order, 'submit', op_id='s1', version=1), 409)
        self.assertEqual((self.order(order), self.snapshot()), before)
        self.assertEqual(self.order(order)['threshold_cents'], NEW_LIMIT)

    def test_live_database_upgrades_in_place(self):
        live = Path(__file__).with_name('live.sqlite3')
        self.assertTrue(live.exists())
        shutil.copyfile(live, self.db)
        pristine = Path(tempfile.mkdtemp()) / 'pristine.sqlite3'
        shutil.copyfile(live, pristine)
        original = {table: self.rows(table, pristine, FIXED_FIELDS[table])
                    for table in FIXED_FIELDS}
        for _ in range(2):
            self.restart()
            self.assertEqual({table: self.rows(table, columns=FIXED_FIELDS[table])
                              for table in original}, original)
        self.assertEqual(dict(self.rows('orders', columns='id,threshold_cents')),
                         {101: LIMIT, 102: LIMIT, 103: LIMIT, 104: LIMIT, 105: LIMIT, 106: LIMIT,
                          107: None, 108: LIMIT, 109: LIMIT,
                          110: NEW_LIMIT, 111: OPS_LIMIT, 112: NEW_LIMIT, 113: OPS_LIMIT, 114: None})
        detail = self.order(108)
        self.assertEqual(set(detail), {*ORDER_FIELDS.split(','), 'threshold_cents', 'audit'})
        self.assertEqual([event['kind'] for event in detail['audit']], ['created', 'submitted', 'department_approved'])
        self.at = BOUNDARY
        self.restart()
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.order(107)['threshold_cents'], OPS_LIMIT)
        self.assertIn(f'适用审批门槛 {OPS_LIMIT // 100} 元', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('chen', 107, 'approve'), 303)
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', 107, 'approve'), 303)
        self.assertEqual(self.order(107)['status'], 'approved')
        self.assertLessEqual(set(self.revisions(107, pristine)), set(self.revisions(107)))
        self.assertEqual(self.revisions(107), [*self.revisions(107, pristine), (1, 4_000_000)])


if __name__ == '__main__':
    unittest.main()

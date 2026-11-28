"""Tests for the 2027-04-01 ops threshold tier and the live database upgrade."""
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

CUTOFF = datetime(2027, 3, 31, 16, tzinfo=timezone.utc)  # 2027-04-00:00 Shanghai


class OpsPolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = CUTOFF - timedelta(days=60)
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

    def test_cutoff_boundary_per_department(self):
        for offset, department, actor, head, limit in (
                (-1, 'ops', 'lin', 'chen', 3_000_000),
                (0, 'ops', 'lin', 'chen', 2_000_000),
                (1, 'ops', 'lin', 'chen', 2_000_000),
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
        self.at = CUTOFF - timedelta(days=30)
        oid = self.create(2_500_000)
        self.assertIsNone(self.order(oid)['threshold_cents'])
        self.at = CUTOFF
        self.restart()
        self.assertEqual(self.post('lin', oid, 'submit', op_id='first'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        # Replaying the locked submit after further restarts keeps the stored threshold.
        self.at = CUTOFF + timedelta(days=400)
        self.restart()
        self.assertEqual(self.post('lin', oid, 'submit', op_id='first'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')

    def test_locked_threshold_survives_revision_and_restart(self):
        # Submitted in February under the 3M regime at a department stage.
        self.at = CUTOFF - timedelta(days=45)
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        # Cross-period amount revision after the cutoff must not re-pick the regime.
        self.at = CUTOFF + timedelta(days=10)
        self.restart()
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_400_000), 303)
        order = self.order(oid)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']),
                         ('submitted', 2, 3_000_000))
        self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')
        # A fresh request after the cutoff with the same amount needs double sign.
        fresh = self.create(2_400_000)
        self.assertEqual(self.post('lin', fresh, 'submit'), 303)
        self.assertEqual(self.order(fresh)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', fresh, 'approve'), 303)
        self.assertEqual(self.order(fresh)['status'], 'finance_pending')

    def test_live_database_upgrades_in_place(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        tables = ('users', 'roles', 'events', 'order_versions', 'operations')
        legacy_cols = 'id,title,supplier,amount_cents,department,requester,status,version'
        # The upgrade may add columns but must not move a single recorded fact.
        facts = {'orders': legacy_cols,
                 'events': 'id,order_id,kind,actor,happened_at,version'}
        columns = lambda t: facts.get(t, '*')
        with sqlite3.connect(self.db) as db:
            already_migrated = 'threshold_cents' in {r[1] for r in db.execute('PRAGMA table_info(orders)')}
            before = {t: db.execute(f'SELECT {columns(t)} FROM {t} ORDER BY rowid').fetchall() for t in tables}
            before['orders'] = db.execute(f'SELECT {legacy_cols} FROM orders ORDER BY rowid').fetchall()
        self.at = CUTOFF + timedelta(hours=1)
        self.restart()
        with sqlite3.connect(self.db) as db:
            after = {t: db.execute(f'SELECT {columns(t)} FROM {t} ORDER BY rowid').fetchall() for t in tables}
            after['orders'] = db.execute(f'SELECT {legacy_cols} FROM orders ORDER BY rowid').fetchall()
            thresholds = dict(db.execute('SELECT id, threshold_cents FROM orders'))
            self.assertEqual(db.execute('SELECT count(*) FROM events WHERE reason IS NOT NULL AND order_id<=109').fetchone()[0], 0)
        self.assertEqual({t: r for t, r in after.items() if t != 'orders'},
                         {t: r for t, r in before.items() if t != 'orders'})
        old_orders = [tuple(row) for row in before['orders']]
        self.assertEqual(already_migrated, any(r[-1] is not None for r in [row for row in old_orders if row[6] != 'draft']))
        self.assertEqual(after['orders'], old_orders)
        legacy_ids = {row['id'] for row in
                      json.loads(Path(__file__).with_name('history.json').read_text())['orders']}
        for row in old_orders:
            if row[0] in legacy_ids:
                self.assertEqual(thresholds[row[0]], None if row[6] == 'draft' else 5_000_000)
            else:
                # Records written after the in-place upgrade keep the regime locked at their first submit.
                self.assertIn(thresholds[row[0]],
                              (None if row[6] == 'draft' else 5_000_000, 3_000_000, 2_000_000))
        # Legacy in-flight orders keep the old regime; the live draft moves to 2M on first submit.
        self.assertEqual(self.post('chen', 103, 'approve'), 303)
        self.assertEqual(self.order(103)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', 103, 'approve'), 303)
        self.assertEqual(self.order(103)['status'], 'approved')
        self.assertIn('50000 元', self.request('lin', '/orders/103')[2].decode())
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.order(107)['threshold_cents'], 2_000_000)
        self.assertIn('20000 元', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('chen', 107, 'approve'), 303)
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', 107, 'approve'), 303)
        self.assertEqual(self.order(107)['status'], 'approved')
        self.assertEqual(self.order(107)['audit'][-1]['kind'], 'finance_approved')


if __name__ == '__main__':
    unittest.main()

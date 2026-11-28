import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from procurement import SHANGHAI
from pathlib import Path
from urllib.parse import urlencode

from procurement import application
from seed import seed


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)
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

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {'events': db.execute('SELECT id,order_id,kind,actor,happened_at,version'
                                         ' FROM events ORDER BY rowid').fetchall(),
                    'order_versions': db.execute('SELECT * FROM order_versions ORDER BY rowid').fetchall(),
                    'operations': db.execute('SELECT * FROM operations ORDER BY rowid').fetchall()}

    def test_migration_preserves_handoff_and_restarts(self):
        # Exercise the supplied database itself via a copy, including its odd historical revision zero.
        original = Path(__file__).with_name('handoff.sqlite3')
        shutil.copyfile(original, self.db)
        # A successful request recorded by the legacy service must still replay.
        with sqlite3.connect(self.db) as db:
            db.execute('INSERT INTO operations VALUES(?,?,?,?)',
                       (109, 'chen', 'legacy-sign', json.dumps(['approve', {}], sort_keys=True)))
        before = self.snapshot()
        with sqlite3.connect(self.db) as db:
            orders = db.execute('SELECT * FROM orders ORDER BY id').fetchall()
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.snapshot(), before)
        with sqlite3.connect(self.db) as db:
            self.assertEqual([row[:-1] for row in db.execute('SELECT * FROM orders ORDER BY id')], orders)
        for row in orders:
            self.assertEqual(self.order(row[0])['threshold_cents'], None if row[6] == 'draft' else 5_000_000)
        self.assertEqual(self.order(101)['version'], 0)
        self.assertEqual(self.post('chen', 109, 'approve', op_id='legacy-sign'), 303)
        self.assertEqual(self.post('chen', 109, 'approve', op_id='legacy-sign', version=1), 409)
        self.assertEqual(self.snapshot(), before)
        self.assertIn('50000 元', self.request('lin', '/orders/101')[2].decode())

    def test_boundary_and_inclusive_amounts(self):
        for offset, limit in ((-1, 5_000_000), (0, 3_000_000), (1, 3_000_000)):
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(offset=offset, cents=cents):
                    self.at = datetime(2026, 12, 31, 16, tzinfo=timezone.utc) + timedelta(microseconds=offset)
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved' if cents < limit else 'finance_pending')

    def test_legacy_draft_and_failed_submission(self):
        self.assertIsNone(self.order(107)['threshold_cents'])
        self.assertEqual(self.post('chen', 107, 'submit'), 403)
        self.assertIsNone(self.order(107)['threshold_cents'])
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.order(107)['threshold_cents'], 3_000_000)
        self.assertIn('30000 元', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('chen', 107, 'approve'), 303)
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.order(105)['status'], 'approved')

    def test_revisions_keep_policy_and_reject_stale_approval(self):
        for oid, limit in ((106, 5_000_000), (107, 3_000_000)):
            if oid == 107:
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
            for version, cents in ((2, limit), (3, limit - 1)):
                self.assertEqual(self.post('lin', oid, 'amount', amount_cents=cents), 303)
                self.app = application(self.db, lambda: self.at)
                before = self.order(oid), self.snapshot()
                for fields in ({}, {'version': version - 1}):
                    self.assertEqual(self.post('chen', oid, 'approve', **fields), 409)
                    self.assertEqual((self.order(oid), self.snapshot()), before)
                self.assertEqual(self.order(oid)['threshold_cents'], limit)
                self.assertEqual(self.post('chen', oid, 'approve', version=version), 303)
                self.assertEqual(self.order(oid)['status'], 'finance_pending' if cents == limit else 'approved')
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=1), 403)

    def test_permissions_noop_and_retry(self):
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)
        before = self.order(107), self.snapshot()
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=4_000_000), 303)
        self.assertEqual((self.order(107), self.snapshot()), before)
        for actor in ('lin', 'fang', 'mei'):
            self.assertEqual(self.post(actor, 107, 'approve'), 403)
        self.assertEqual(self.post('jun', 107, 'approve', op_id='head'), 303)
        self.assertEqual(self.post('jun', 107, 'approve'), 403)
        self.assertEqual(self.post('mei', 107, 'approve', op_id='finance'), 303)
        before = self.order(107), self.snapshot()
        self.at += timedelta(days=365)
        self.app = application(self.db, lambda: self.at)
        for actor, op, token in (('lin', 'submit', 'submit'), ('jun', 'approve', 'head'), ('mei', 'approve', 'finance')):
            self.assertEqual(self.post(actor, 107, op, op_id=token), 303)
            self.assertEqual(self.post(actor, 107, op, op_id=token, version=1), 409)
        self.assertEqual((self.order(107), self.snapshot()), before)
        oid = self.create(4_000_000, 'jun')
        self.assertEqual(self.post('jun', oid, 'submit'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 403)

    def test_ops_policy_from_april(self):
        boundary = datetime(2027, 3, 31, 16, tzinfo=timezone.utc)  # 2027-04-01 00:00 Shanghai
        for offset, ops_limit in ((-1, 3_000_000), (0, 2_000_000), (1, 2_000_000)):
            for cents, final in ((ops_limit - 1, 'approved'), (ops_limit, 'finance_pending'),
                                 (ops_limit + 1, 'finance_pending')):
                if cents == 3_000_000 - 1 and offset == -1:
                    continue
                with self.subTest(offset=offset, cents=cents):
                    self.at = boundary + timedelta(microseconds=offset)
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], ops_limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], final)

    def test_ops_policy_from_may(self):
        boundary = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)  # 2027-05-01 00:00 Shanghai
        for offset, ops_limit in ((-1, 2_000_000), (0, 2_500_000), (1, 2_500_000)):
            for cents, final in ((ops_limit - 1, 'approved'), (ops_limit, 'finance_pending'),
                                 (ops_limit + 1, 'finance_pending')):
                with self.subTest(offset=offset, cents=cents):
                    self.at = boundary + timedelta(microseconds=offset)
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], ops_limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], final)

    def test_may_switch_locks_and_pages(self):
        # A draft created in April takes the May limit only from its first successful submission.
        self.at = datetime(2027, 4, 20, tzinfo=SHANGHAI)
        oid = self.create(2_400_000)
        self.at = datetime(2027, 5, 1, tzinfo=SHANGHAI)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_500_000)
        self.assertIn('25000 元', self.request('lin', f'/orders/{oid}')[2].decode())
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')
        self.assertEqual(self.post('lin', oid, 'cancel', reason='不再采购', version=1), 409)
        self.assertEqual(self.order(oid)['status'], 'approved')
        cancel = self.create(2_600_000)
        self.assertEqual(self.post('lin', cancel, 'submit'), 303)
        self.assertEqual(self.order(cancel)['threshold_cents'], 2_500_000)
        self.assertEqual(self.post('lin', cancel, 'cancel', reason='重复申请', version=1), 303)
        self.assertEqual(self.order(cancel)['status'], 'cancelled')
        sales = self.create(2_500_000, 'yan')
        self.assertEqual(self.post('yan', sales, 'submit'), 303)
        self.assertEqual(self.order(sales)['threshold_cents'], 3_000_000)

    def test_april_lock_survives_may_switch(self):
        self.at = datetime(2027, 4, 15, tzinfo=SHANGHAI)
        oid = self.create(2_200_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.at = datetime(2027, 5, 2, tzinfo=SHANGHAI)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')
        # Revisions after the switch keep comparing against the locked April threshold.
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_100_000, version=1), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', oid, 'approve', version=2), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_other_departments_stay_at_three_million(self):
        self.at = datetime(2027, 4, 1, 12, tzinfo=SHANGHAI)
        for actor in ('yan', 'mei'):
            with self.subTest(actor=actor):
                oid = self.create(2_500_000, actor)
                self.assertEqual(self.post(actor, oid, 'submit'), 303)
                self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
                if actor == 'yan':
                    self.assertEqual(self.post('fang', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved')

    def test_draft_and_period_lock_for_ops(self):
        # A draft created before April takes the ops limit from its first successful submission.
        self.at = datetime(2027, 2, 1, tzinfo=SHANGHAI)
        oid = self.create(2_500_000)
        self.assertIsNone(self.order(oid)['threshold_cents'])
        self.at = datetime(2027, 4, 1, tzinfo=SHANGHAI)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='later'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        # Submitted under the January regime, the lock survives revisions, clock changes and restarts.
        self.at = datetime(2027, 1, 15, tzinfo=SHANGHAI)
        jan = self.create(1_500_000)
        self.assertEqual(self.post('lin', jan, 'submit'), 303)
        self.assertEqual(self.order(jan)['threshold_cents'], 3_000_000)
        self.at = datetime(2027, 5, 1, tzinfo=SHANGHAI)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.order(jan)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('lin', jan, 'amount', amount_cents=2_500_000), 303)
        self.assertEqual(self.order(jan)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('chen', jan, 'approve', version=2), 303)
        self.assertEqual(self.order(jan)['status'], 'approved')
        # Replaying the submission after the April switch keeps the locked threshold.
        replay = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', jan, 'submit', op_id='nope', app=replay), 409)
        self.assertEqual(self.order(jan)['threshold_cents'], 3_000_000)
        self.assertIn('20000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_live_database_upgrades_in_place(self):
        # The live business database continues from its current (already upgraded) shape.
        live = Path(__file__).with_name('live.sqlite3')
        shutil.copyfile(live, self.db)
        with sqlite3.connect(self.db) as db:
            had_column = 'threshold_cents' in {row[1] for row in db.execute('PRAGMA table_info(orders)')}
            rows = db.execute('SELECT * FROM orders ORDER BY rowid').fetchall()
            before = self.snapshot()
        self.app = application(self.db, lambda: self.at)
        self.app = application(self.db, lambda: self.at)
        with sqlite3.connect(self.db) as db:
            self.assertIn('threshold_cents', {row[1] for row in db.execute('PRAGMA table_info(orders)')})
            after = db.execute('SELECT * FROM orders ORDER BY rowid').fetchall()
            self.assertEqual([row if had_column else row[:-1] for row in after], rows)
            self.assertEqual(self.snapshot(), before)
            for row in after:
                if row[6] == 'draft':
                    self.assertIsNone(row[-1])
                else:
                    self.assertIn(row[-1], (2_000_000, 3_000_000, 5_000_000))
        # New May submissions against the upgraded live database lock the new ops limit
        # without recomputing any historical regime.
        self.at = datetime(2027, 5, 1, tzinfo=SHANGHAI)
        before_rows = [row for row in after]
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_500_000)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT * FROM orders ORDER BY rowid').fetchall()[:-1], before_rows)

    def test_concurrent_retry_and_revision_approval(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.post('lin', 107, 'submit', op_id='same'), range(2)))
        self.assertEqual(results, [303, 303])
        self.assertEqual(sum(e['kind'] == 'submitted' for e in self.order(107)['audit']), 1)
        with ThreadPoolExecutor(max_workers=2) as pool:
            revise = pool.submit(self.post, 'lin', 107, 'amount', amount_cents=6_000_000, version=1)
            approve = pool.submit(self.post, 'chen', 107, 'approve', version=1)
            self.assertEqual(revise.result(), 303)
            self.assertIn(approve.result(), (303, 409))
        order = self.order(107)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('submitted', 2, 3_000_000))
        self.assertEqual(order['audit'][-1]['kind'], 'amount_changed')


if __name__ == '__main__':
    unittest.main()

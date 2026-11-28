"""Policy upgrade integration tests through the real WSGI and SQLite boundaries."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Barrier
from urllib.parse import urlencode
from unittest.mock import patch

import procurement
from procurement import application
from seed import seed

CUTOVER = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.db = Path(self.directory.name) / 'orders.sqlite3'
        seed(self.db)
        self.at = CUTOVER
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, fields=None, app=None):
        body = urlencode(fields or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if fields is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join((app or self.app)(env, lambda s, h: response.append((int(s[:3]), dict(h)))))
        return *response[0], result

    def order(self, oid):
        code, _, body = self.request('lin', f'/api/orders/{oid}')
        self.assertEqual(code, 200)
        return json.loads(body)

    def post(self, actor, oid, op, fields=None, expected=303):
        response = self.request(actor, f'/orders/{oid}/{op}', fields or {})
        self.assertEqual(response[0], expected)
        if expected == 303:
            self.assertEqual(response[1]['Location'], f'/orders/{oid}')

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
                                       {'title': '新采购', 'supplier': '设备商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def test_cutover_and_inclusive_amount_boundaries(self):
        for at, threshold in ((CUTOVER - timedelta(microseconds=1), 5_000_000),
                              (CUTOVER, 3_000_000),
                              (CUTOVER.astimezone(timezone(timedelta(hours=8))), 3_000_000)):
            for cents in (threshold - 1, threshold, threshold + 1):
                with self.subTest(at=at, cents=cents):
                    self.at = at
                    oid = self.create(cents)
                    self.post('lin', oid, 'submit')
                    self.post('chen', oid, 'approve')  # Legacy client at revision one.
                    order = self.order(oid)
                    self.assertEqual(order['threshold_cents'], threshold)
                    self.assertEqual(order['status'], 'approved' if cents < threshold else 'finance_pending')
                    if cents >= threshold:
                        self.post('mei', oid, 'approve', {'version': 1})
                        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_draft_first_success_and_restart(self):
        self.at = CUTOVER - timedelta(seconds=1)
        self.post('chen', 107, 'submit', expected=403)
        self.assertIsNone(self.order(107)['threshold_cents'])
        self.at = CUTOVER
        self.post('lin', 107, 'submit', {'op_id': 'submit'})
        self.app = application(self.db, lambda: CUTOVER + timedelta(days=400))
        self.post('lin', 107, 'submit', {'op_id': 'submit'})
        self.assertEqual(self.order(107)['threshold_cents'], 3_000_000)
        html = self.request('lin', '/orders/107')[2].decode()
        self.assertIn('适用审批门槛 30000 元', html)
        self.post('chen', 107, 'approve')
        self.assertEqual(self.order(107)['status'], 'finance_pending')

    def test_old_policy_frozen_across_year_and_amount_revisions(self):
        self.at = CUTOVER - timedelta(microseconds=1)
        oid = self.create(4_000_000)
        self.post('lin', oid, 'submit')
        self.at = CUTOVER + timedelta(days=1)
        for cents, status in ((5_000_000, 'finance_pending'), (4_000_000, 'approved')):
            self.post('lin', oid, 'amount', {'amount_cents': cents})
            order = self.order(oid)
            self.assertEqual(order['threshold_cents'], 5_000_000)
            self.post('chen', oid, 'approve', {'version': order['version']})
            self.assertEqual(self.order(oid)['status'], status)
        self.assertIn('适用审批门槛 50000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_revision_permission_and_replay_preservation(self):
        self.post('lin', 107, 'submit', {'op_id': 's'})
        for actor in ('lin', 'fang', 'mei'):
            self.post(actor, 107, 'approve', expected=403)
        self.post('jun', 107, 'approve', {'op_id': 'a', 'version': 1})
        self.post('jun', 107, 'approve', {'version': 1}, expected=403)
        before = self.order(107)
        self.post('lin', 107, 'amount', {'amount_cents': 4_000_000, 'op_id': 'same'})
        self.assertEqual(before, self.order(107))
        self.post('lin', 107, 'amount', {'amount_cents': 3_000_000, 'op_id': 'change'})
        revised = self.order(107)
        self.assertEqual(revised['version'], 2)
        self.assertEqual(revised['status'], 'submitted')
        self.assertEqual(revised['threshold_cents'], 3_000_000)
        for fields in ({}, {'version': 1}):
            self.post('chen', 107, 'approve', fields, expected=409)
            self.assertEqual(revised, self.order(107))
        self.post('lin', 107, 'amount', {'amount_cents': 3_000_000, 'op_id': 'change'})
        self.post('jun', 107, 'approve', {'op_id': 'a', 'version': 1})
        self.assertEqual(revised, self.order(107))
        self.post('jun', 107, 'approve', {'op_id': 'a', 'version': 2}, expected=409)
        self.post('lin', 107, 'amount', {'amount_cents': 1, 'op_id': 'change'}, expected=409)
        self.post('chen', 107, 'approve', {'version': 2})
        self.post('mei', 107, 'approve', {'version': 2})
        finished = self.order(107)
        self.post('lin', 107, 'amount', {'amount_cents': 1}, expected=403)
        self.assertEqual(finished, self.order(107))
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=107 ORDER BY version').fetchall(),
                             [(0, 4_000_000), (1, 4_000_000), (2, 3_000_000)])

    def test_invalid_amount_and_self_approval(self):
        oid = self.create(3_000_000, 'jun')
        self.post('jun', oid, 'submit')
        self.post('jun', oid, 'approve', expected=403)
        for raw in ('0', '-1', '3.5', 'abc', '1000000000001'):
            before = self.order(oid)
            self.post('jun', oid, 'amount', {'amount_cents': raw}, expected=400)
            self.assertEqual(before, self.order(oid))

    def test_inflight_legacy_and_new_policy_downward_revision(self):
        self.post('mei', 108, 'approve')
        self.assertEqual(self.order(108)['threshold_cents'], 5_000_000)
        self.post('lin', 106, 'amount', {'amount_cents': 4_000_000})
        self.post('chen', 106, 'approve', {'version': 2})
        self.assertEqual(self.order(106)['status'], 'approved')
        self.post('lin', 107, 'submit')
        self.post('chen', 107, 'approve')
        self.post('lin', 107, 'amount', {'amount_cents': 2_999_999})
        self.post('chen', 107, 'approve', {'version': 2})
        order = self.order(107)
        self.assertEqual((order['status'], order['threshold_cents']), ('approved', 3_000_000))

    def test_detail_is_one_snapshot_during_concurrent_change(self):
        # WAL permits the writer to commit between the detail's order and audit
        # queries. The read transaction must still return the old complete view.
        with sqlite3.connect(self.db) as db:
            db.execute('PRAGMA journal_mode=WAL')
        before = self.order(105)
        original = procurement.envelope

        def interleave(db, order):
            with ThreadPoolExecutor(1) as pool:
                response = pool.submit(self.request, 'lin', '/orders/105/amount',
                                       {'amount_cents': 5_000_000}).result(timeout=5)
            self.assertEqual(response[0], 303)
            return original(db, order)

        with patch('procurement.envelope', interleave):
            during = self.order(105)
        self.assertEqual(during, before)
        after = self.order(105)
        self.assertEqual(after['version'], 2)
        self.assertEqual(after['audit'][-1]['version'], 2)

    def test_handoff_migration_preserves_all_legacy_facts_and_tokens(self):
        legacy = Path(self.directory.name) / 'handoff.sqlite3'
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), legacy)
        with sqlite3.connect(legacy) as db:
            payload = json.dumps(['approve', {}], sort_keys=True)
            db.execute('INSERT INTO operations VALUES(?,?,?,?)', (109, 'chen', 'old', payload))
            tables = ('users', 'roles', 'events', 'order_versions', 'operations')
            before = {t: db.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall() for t in tables}
            orders = db.execute('SELECT * FROM orders ORDER BY id').fetchall()
        for _ in range(2):
            app = application(legacy, lambda: CUTOVER)
            self.assertEqual(self.request('chen', '/orders/109/approve', {'op_id': 'old'}, app)[0], 303)
            detail = json.loads(self.request('lin', '/api/orders/101', app=app)[2])
            self.assertEqual(detail['threshold_cents'], 5_000_000)
            self.assertEqual(detail['version'], 0)  # Do not normalize historical inconsistencies.
        with sqlite3.connect(legacy) as db:
            for table, rows in before.items():
                self.assertEqual(db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall(), rows)
            after = db.execute('SELECT * FROM orders ORDER BY id').fetchall()
            self.assertEqual([row[:-1] for row in after], orders)
            self.assertTrue(all(row[-1] == (None if row[6] == 'draft' else 5_000_000) for row in after))

    def test_concurrent_retries_and_revision_approval_race(self):
        barrier = Barrier(2)
        def submit():
            barrier.wait()
            return self.request('lin', '/orders/107/submit', {'op_id': 'same'})[0]
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(lambda _: submit(), range(2)))
        self.assertEqual(results, [303, 303])
        self.assertEqual([e['kind'] for e in self.order(107)['audit']].count('submitted'), 1)
        barrier = Barrier(2)
        def race(action):
            barrier.wait()
            if action == 'approve':
                return self.request('chen', '/orders/107/approve', {'version': 1})[0]
            return self.request('lin', '/orders/107/amount', {'amount_cents': 5_000_000})[0]
        with ThreadPoolExecutor(2) as pool:
            approve, change = list(pool.map(race, ('approve', 'amount')))
        self.assertIn(approve, (303, 409))
        self.assertEqual(change, 303)
        order = self.order(107)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('submitted', 2, 3_000_000))
        self.assertEqual(order['audit'][-1]['kind'], 'amount_changed')


if __name__ == '__main__':
    unittest.main()

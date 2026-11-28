"""Policy upgrade exercised through the WSGI interface and real legacy SQLite."""
import io
import json
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Barrier
from urllib.parse import urlencode

from procurement import application
from seed import seed

CUTOVER = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.db = Path(self.directory.name) / 'legacy.db'
        seed(self.db)
        self.at = CUTOVER
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        response = []
        env = dict(REQUEST_METHOD='GET' if data is None else 'POST', PATH_INFO=path,
                   REMOTE_USER=actor, CONTENT_LENGTH=str(len(body)), **{'wsgi.input': io.BytesIO(body)})
        result = b''.join((app or self.app)(env, lambda status, headers: response.append(
            (int(status[:3]), dict(headers)))))
        return response[0][0], response[0][1], result

    def order(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **data):
        return self.request(actor, f'/orders/{oid}/{op}', data)[0]

    def create(self, cents):
        code, headers, _ = self.request('lin', '/orders', dict(
            title='新采购', supplier='供应商', amount_cents=cents))
        self.assertEqual(code, 303)
        return int(headers['Location'].rsplit('/', 1)[1])

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {t: db.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall()
                    for t in ('orders', 'order_versions', 'events', 'operations')}

    def test_legacy_successful_request_replay_and_parallel_migration(self):
        legacy = Path(self.directory.name) / 'another.db'
        seed(legacy)
        payload = json.dumps(['submit', {}], sort_keys=True)
        with sqlite3.connect(legacy) as db:
            db.execute('INSERT INTO operations VALUES(?,?,?,?)', (105, 'lin', 'old', payload))
        with ThreadPoolExecutor(max_workers=2) as pool:
            apps = list(pool.map(lambda _: application(legacy, lambda: self.at), range(2)))
        for app in apps:
            self.assertEqual(self.request('lin', '/orders/105/submit', {'op_id': 'old'}, app)[0], 303)
        with sqlite3.connect(legacy) as db:
            self.assertEqual(db.execute('SELECT payload FROM operations').fetchall(), [(payload,)])
            self.assertEqual(db.execute("SELECT count(*) FROM events WHERE order_id=105 AND kind='submitted'").fetchone()[0], 1)

    def test_failed_submission_does_not_pin_policy(self):
        self.at = CUTOVER-timedelta(seconds=1)
        before = self.snapshot()
        self.assertEqual(self.post('chen', 107, 'submit', op_id='denied'), 403)
        self.assertEqual(before, self.snapshot())
        self.at = CUTOVER
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.order(107)['threshold_cents'], 3000000)

    def test_boundary_and_equal_threshold(self):
        for at, threshold in ((CUTOVER-timedelta(microseconds=1), 5000000),
                              (CUTOVER, 3000000), (CUTOVER+timedelta(seconds=1), 3000000)):
            for delta in (-1, 0, 1):
                with self.subTest(at=at, delta=delta):
                    oid = self.create(threshold+delta)
                    self.at = at
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], threshold)
                    self.at = CUTOVER+timedelta(days=10)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved' if delta < 0 else 'finance_pending')

    def test_legacy_migration_and_restart_preserve_history(self):
        fixture = json.loads(Path(__file__).with_name('history.json').read_text())
        with sqlite3.connect(self.db) as db:
            db.row_factory = sqlite3.Row
            for table in ('events', 'order_versions'):
                self.assertEqual([dict(r) for r in db.execute(f'SELECT * FROM {table}')], fixture[table])
        before = self.snapshot()
        application(self.db)
        self.assertEqual(before, self.snapshot())
        for oid in (101, 102, 103, 104, 105, 106, 108, 109):
            self.assertEqual(self.order(oid)['threshold_cents'], 5000000)
        self.assertIn('50000 元', self.request('lin', '/orders/101')[2].decode())
        self.assertEqual(self.post('mei', 104, 'approve'), 303)
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.order(105)['status'], 'approved')

    def test_draft_uses_submission_time_and_survives_revision(self):
        self.assertIsNone(self.order(107)['threshold_cents'])
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=3000000), 303)
        self.assertEqual(self.post('chen', 107, 'approve', version=2), 303)
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.assertEqual(self.order(107)['threshold_cents'], 3000000)
        self.assertIn('30000 元', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('lin', 106, 'amount', amount_cents=4000000), 303)
        self.assertEqual(self.post('chen', 106, 'approve', version=2), 303)
        self.assertEqual(self.order(106)['status'], 'approved')
        self.assertEqual(self.order(106)['threshold_cents'], 5000000)

    def test_permissions_stale_versions_and_noop(self):
        self.post('lin', 107, 'submit')
        for actor in ('lin', 'fang', 'mei'):
            before = self.snapshot()
            self.assertEqual(self.post(actor, 107, 'approve'), 403)
            self.assertEqual(before, self.snapshot())
        before = self.snapshot()
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=4000000), 303)
        self.assertEqual(before, self.snapshot())
        self.assertEqual(self.post('jun', 107, 'approve'), 303)
        self.assertEqual(self.post('jun', 107, 'approve'), 403)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=5000000), 303)
        for fields in ({}, {'version': 1}):
            before = self.snapshot()
            self.assertEqual(self.post('chen', 107, 'approve', **fields), 409)
            self.assertEqual(before, self.snapshot())
        self.assertEqual(self.post('jun', 107, 'approve', version=2), 303)
        self.assertEqual(self.post('mei', 107, 'approve', version=2), 303)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=1), 403)

    def test_replay_and_conflict_all_operations(self):
        for actor, op, fields in (
                ('lin', 'submit', {}), ('lin', 'amount', {'amount_cents': 3500000}),
                ('chen', 'approve', {'version': 2}), ('mei', 'approve', {'version': 2})):
            token = actor+op
            self.assertEqual(self.post(actor, 107, op, op_id=token, **fields), 303)
            before = self.snapshot()
            self.assertEqual(self.post(actor, 107, op, op_id=token, **fields), 303)
            self.assertEqual(before, self.snapshot())
            self.assertEqual(self.post(actor, 107, op, op_id=token, **{**fields, 'version': 999}), 409)
            self.assertEqual(before, self.snapshot())
        # Successful submit can be retried after completion and restart.
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', 107, 'submit', op_id='linsubmit'), 303)

    def test_concurrent_submit_retries_and_revision_approval(self):
        def race(actions):
            barrier = Barrier(len(actions))
            def run(action):
                barrier.wait()
                return action()
            with ThreadPoolExecutor(max_workers=len(actions)) as pool:
                return list(pool.map(run, actions))
        self.assertEqual(race([lambda: self.post('lin', 107, 'submit', op_id='same')]*2), [303, 303])
        self.assertEqual(sum(e['kind']=='submitted' for e in self.order(107)['audit']), 1)
        codes = race([lambda: self.post('chen', 107, 'approve', version=1),
                      lambda: self.post('lin', 107, 'amount', amount_cents=6000000)])
        self.assertIn(codes, ([303, 303], [409, 303]))
        order = self.order(107)
        self.assertEqual((order['version'], order['status'], order['threshold_cents']), (2, 'submitted', 3000000))
        self.assertEqual(order['audit'][-1]['kind'], 'amount_changed')


if __name__ == '__main__':
    unittest.main()

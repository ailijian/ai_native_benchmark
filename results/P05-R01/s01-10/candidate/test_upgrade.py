"""Regression coverage for the 2027 approval threshold upgrade."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode
from wsgiref.util import setup_testing_defaults

from procurement import CURRENT_LIMIT, LEGACY_LIMIT, SHANGHAI, application
from seed import SCHEMA, seed

BEFORE = datetime(2026, 12, 31, 23, 59, tzinfo=SHANGHAI)
AFTER = datetime(2027, 1, 1, 0, 0, tzinfo=SHANGHAI)


def legacy_database(path, orders, versions=(), events=()):
    """Create an untouched old-format database: only the legacy schema and the given rows."""
    fixture = json.loads(Path(__file__).with_name('history.json').read_text())
    with closing(sqlite3.connect(path)) as db, db:
        db.execute('PRAGMA foreign_keys=ON')
        db.executescript(SCHEMA)
        for user in fixture['users']:
            db.execute('INSERT INTO users VALUES(?,?)', (user['id'], user['department']))
        for role in fixture['roles']:
            db.execute('INSERT INTO roles VALUES(?,?)', (role['user_id'], role['role']))
        db.executemany('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?)', orders)
        db.executemany('INSERT INTO order_versions VALUES(?,?,?)', versions)
        db.executemany('INSERT INTO events VALUES(?,?,?,?,?,?)', events)


def recorded_history(path):
    """Every historical fact the old system left behind, in stored order."""
    queries = {
        'orders': 'SELECT id, title, supplier, amount_cents, department, requester, status, version FROM orders ORDER BY id',
        'order_versions': 'SELECT order_id, version, amount_cents FROM order_versions ORDER BY order_id, version',
        'events': 'SELECT id, order_id, kind, actor, happened_at, version FROM events ORDER BY id',
        'operations': 'SELECT order_id, actor, op_id, payload FROM operations ORDER BY order_id, actor, op_id',
    }
    with closing(sqlite3.connect(path)) as db:
        return {name: db.execute(sql).fetchall() for name, sql in queries.items()}


class UpgradeTests(unittest.TestCase):
    def build(self, database=None, clock=AFTER):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = database or Path(directory.name) / 'orders.db'
        if database is None:
            seed(self.db)
        self.at = clock
        self.order = None
        return self.db

    def build_copy_of_handoff(self, clock=AFTER):
        return self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'), clock)

    def build_legacy(self, orders, versions=(), events=(), clock=AFTER):
        path = self.build(Path(tempfile.mkdtemp()) / 'legacy.sqlite3', clock)
        legacy_database(path, orders, versions, events)
        return path

    def policies(self):
        with closing(sqlite3.connect(self.db)) as db:
            return dict(db.execute('SELECT id, policy_limit_cents FROM orders ORDER BY id').fetchall())

    def tick(self, moment=None):
        self.at = moment or self.at

    def request(self, actor, path, method='GET', data=None):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition('?')
        env = {'REQUEST_METHOD': method, 'PATH_INFO': route, 'QUERY_STRING': query,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)),
               'CONTENT_TYPE': 'application/x-www-form-urlencoded', 'wsgi.input': io.BytesIO(body)}
        setup_testing_defaults(env)
        content = b''.join(application(self.db, lambda: self.at)(env, lambda c, h: status.append((int(c[:3]), dict(h)))))
        return status[0][0], status[0][1], content

    def detail(self, oid, actor='lin'):
        return json.loads(self.request(actor, f'/api/orders/{oid}')[2])

    def create(self, cents, actor='lin'):
        status, headers, _ = self.request(actor, '/orders', 'POST',
                                          {'title': '跨年采购', 'supplier': '恒星设备', 'amount_cents': cents})
        self.assertEqual(status, 303)
        self.order = headers['Location']
        return self.order

    def test_handoff_database_upgrades_in_place(self):
        copy = self.build_copy_of_handoff()
        before = recorded_history(copy)
        self.assertEqual({oid: self.detail(oid)['threshold_cents'] for oid in (101, 102, 103, 104, 105, 108, 109)},
                         {oid: LEGACY_LIMIT for oid in (101, 102, 103, 104, 105, 108, 109)})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0], 21)
            # Order 101 is a genuine inconsistency left by the old system: its header was written at
            # revision 0 while its audit cites revision 1, and it has no amount revisions at all.
            # Those rows are history, so they stay exactly as recorded.
            self.assertEqual(db.execute('SELECT version FROM orders WHERE id=101').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT * FROM order_versions WHERE order_id=101').fetchall(), [])
            self.assertEqual(db.execute("SELECT kind,actor FROM events WHERE order_id=104 ORDER BY id").fetchall(),
                             [('created', 'lin'), ('submitted', 'lin'), ('department_approved', 'chen')])
        again = self.detail(102)['threshold_cents']
        self.assertEqual(again, LEGACY_LIMIT)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM order_versions').fetchone()[0], 12)
        self.assertEqual(recorded_history(copy), before)

    def test_upgrade_never_invents_revisions_or_rewrites_orders(self):
        copy = self.build_copy_of_handoff()
        before = recorded_history(copy)
        self.assertEqual(self.detail(101)['version'], 0)
        for oid in (102, 103, 104, 105, 106, 107, 108, 109):
            self.detail(oid)
        self.assertEqual(recorded_history(copy), before)
        # Reopening later with another clock must not produce a second version of the past either.
        self.tick(BEFORE)
        self.assertEqual(self.detail(104)['threshold_cents'], LEGACY_LIMIT)
        self.tick(datetime(2028, 6, 1, tzinfo=SHANGHAI))
        self.assertEqual(self.detail(104)['threshold_cents'], LEGACY_LIMIT)
        self.assertEqual(recorded_history(copy), before)

    def test_draft_history_waits_for_its_first_submission(self):
        self.build_copy_of_handoff()
        before = recorded_history(self.db)
        self.assertEqual(self.request('lin', '/orders/107')[0], 200)
        self.assertIsNone(self.policies()[107])
        self.assertEqual(recorded_history(self.db), before)
        self.assertEqual(self.request('lin', '/orders/107/submit', 'POST')[0], 303)
        self.assertEqual(self.policies()[107], CURRENT_LIMIT)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0], 22)
            self.assertEqual(db.execute('SELECT * FROM order_versions WHERE order_id=107 ORDER BY version').fetchall(),
                             [(107, 0, 4000000), (107, 1, 4000000)])

    def test_policy_follows_the_recorded_submission_moment(self):
        self.build_legacy([(201, '旧制度在途', '恒星设备', 4000000, 'ops', 'lin', 'submitted', 1)],
                          [(201, 1, 4000000)],
                          [(1, 201, 'submitted', 'lin', '2026-12-31 10:00:00', 1),
                           (2, 201, 'submitted', 'lin', '2027-01-02 10:00:00', 1)],
                          clock=datetime(2028, 1, 1, tzinfo=SHANGHAI))
        self.assertEqual(self.detail(201)['threshold_cents'], LEGACY_LIMIT)
        self.build_legacy([(202, '记录晚于生效日', '恒星设备', 4000000, 'ops', 'lin', 'submitted', 1)],
                          [(202, 1, 4000000)],
                          [(1, 202, 'submitted', 'lin', '2027-01-02 10:00:00', 1)],
                          clock=datetime(2028, 1, 1, tzinfo=SHANGHAI))
        self.assertEqual(self.detail(202)['threshold_cents'], CURRENT_LIMIT)

    def test_order_without_submission_record_keeps_the_old_regime(self):
        # The legacy audit cites a revision the header never reached and no submission was recorded.
        self.build_legacy([(203, '缺提交记录', '成套仪器', 9000000, 'ops', 'lin', 'approved', 0)],
                          [(203, 0, 8800000)],
                          [(1, 203, 'department_approved', 'chen', '2026-09-01 08:00:00', 3)],
                          clock=AFTER)
        before = recorded_history(self.db)
        self.assertEqual(self.detail(203)['threshold_cents'], LEGACY_LIMIT)
        self.assertEqual(self.detail(203)['version'], 0)
        self.assertEqual(self.policies(), {203: LEGACY_LIMIT})
        self.assertEqual(recorded_history(self.db), before)

    def test_handed_over_success_records_survive_restart(self):
        # The old system logged this successful approval; its effect is already in the audit.
        self.build_legacy([(204, '重放老单据', '恒星设备', 4000000, 'ops', 'lin', 'finance_pending', 1)],
                          [(204, 1, 4000000)],
                          [(1, 204, 'submitted', 'lin', '2026-12-30 08:00:00', 1),
                           (2, 204, 'department_approved', 'chen', '2026-12-30 09:00:00', 1)])
        stored = json.dumps(['approve', {}], sort_keys=True)
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute('INSERT INTO operations VALUES(204,?,?,?)', ('chen', 'old-1', stored))
        first = self.request('chen', '/orders/204/approve', 'POST', {'op_id': 'old-1'})
        self.assertEqual((first[0], first[1]['Location']), (303, '/orders/204'))
        self.assertEqual(self.detail(204)['status'], 'finance_pending')
        self.tick(BEFORE)
        again = self.request('chen', '/orders/204/approve', 'POST', {'op_id': 'old-1'})
        self.assertEqual((again[0], again[1]['Location']), (303, '/orders/204'))
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0], 2)
            self.assertEqual(db.execute('SELECT order_id,actor,op_id,payload FROM operations').fetchall(),
                             [(204, 'chen', 'old-1', stored)])

    def test_inflight_legacy_order_keeps_old_threshold(self):
        self.build_copy_of_handoff()
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST')[0], 303)
        self.assertEqual(self.detail(105)['status'], 'approved')
        self.assertEqual(self.request('mei', '/orders/108/approve', 'POST')[0], 303)
        self.assertEqual(self.detail(108)['status'], 'approved')

    def test_new_submission_uses_lower_threshold(self):
        self.build()
        path = self.create(4_000_000)
        self.assertEqual(self.request('lin', path)[2].decode().count('适用审批门槛'), 1)
        oid = int(path.rsplit('/', 1)[1])
        self.assertEqual(self.request('lin', path + '/submit', 'POST')[0], 303)
        self.assertEqual(self.detail(oid)['threshold_cents'], CURRENT_LIMIT)
        self.assertEqual(self.request('chen', path + '/approve', 'POST')[0], 303)
        self.assertEqual(self.detail(oid)['status'], 'finance_pending')
        self.assertEqual(self.request('mei', path + '/approve', 'POST')[0], 303)
        self.assertEqual(self.detail(oid)['status'], 'approved')
        self.assertEqual(self.detail(oid)['threshold_cents'], CURRENT_LIMIT)

    def test_draft_before_effective_date_locks_policy_on_submit(self):
        self.build_copy_of_handoff()
        self.assertEqual(self.request('lin', '/orders/107/submit', 'POST')[0], 303)
        self.assertEqual(self.detail(107)['threshold_cents'], CURRENT_LIMIT)
        self.assertEqual(self.request('chen', '/orders/107/approve', 'POST')[0], 303)
        self.assertEqual(self.detail(107)['status'], 'finance_pending')

    def test_amount_revision_keeps_first_policy(self):
        self.build(clock=BEFORE)
        path = self.create(2_500_000)
        oid = int(path.rsplit('/', 1)[1])
        self.assertEqual(self.request('lin', path + '/submit', 'POST')[0], 303)
        self.assertEqual(self.detail(oid)['threshold_cents'], LEGACY_LIMIT)
        self.tick(AFTER)
        self.assertEqual(self.request('lin', path + '/amount', 'POST', {'amount_cents': '4000000', 'version': '1'})[0], 303)
        body = self.detail(oid)
        self.assertEqual((body['status'], body['version'], body['threshold_cents']), ('submitted', 2, LEGACY_LIMIT))
        self.assertEqual(self.request('chen', path + '/approve', 'POST', {'version': '2'})[0], 303)
        self.assertEqual(self.detail(oid)['status'], 'approved')
        self.assertEqual(self.detail(oid)['audit'][-1]['version'], 2)

    def test_detail_pages_explain_the_threshold(self):
        self.build_copy_of_handoff()
        self.assertIn('适用审批门槛 50000 元', self.request('lin', '/orders/105')[2].decode())
        self.assertIn('适用审批门槛 30000 元', self.request('lin', '/orders/107')[2].decode())

    def test_legacy_client_still_blocked_after_revision(self):
        self.build_copy_of_handoff()
        self.assertEqual(self.request('lin', '/orders/103/amount', 'POST', {'amount_cents': '9000000', 'version': '1'})[0], 303)
        self.assertEqual(self.request('chen', '/orders/103/approve', 'POST')[0], 409)
        self.assertEqual(self.request('chen', '/orders/103/approve', 'POST', {'version': '1'})[0], 409)
        body = self.detail(103)
        self.assertEqual((body['status'], body['version'], body['amount_cents']), ('submitted', 2, 9000000))
        self.assertEqual(self.request('chen', '/orders/103/approve', 'POST', {'version': '2'})[0], 303)

    def test_replay_and_conflict_of_idempotent_operation(self):
        self.build()
        path = self.create(4_000_000)
        oid = int(path.rsplit('/', 1)[1])
        first = self.request('lin', path + '/submit', 'POST', {'op_id': 'abc'})
        replay = self.request('lin', path + '/submit', 'POST', {'op_id': 'abc'})
        self.assertEqual((first[0], replay[0], first[1]['Location']), (303, 303, replay[1]['Location']))
        self.assertEqual(len([e for e in self.detail(oid)['audit'] if e['kind'] == 'submitted']), 1)
        self.assertEqual(self.request('lin', path + '/submit', 'POST', {'op_id': 'abc', 'version': '9'})[0], 409)

    def test_finance_tools_still_read_amount_revisions(self):
        self.build_copy_of_handoff()
        path = self.create(1_500_000)
        oid = int(path.rsplit('/', 1)[1])
        self.request('lin', path + '/submit', 'POST')
        self.request('lin', path + '/amount', 'POST', {'amount_cents': '3500000', 'version': '1'})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=? ORDER BY version',
                                        (oid,)).fetchall(), [(0, 1500000), (1, 1500000), (2, 3500000)])
            self.assertEqual(db.execute('SELECT amount_cents FROM orders WHERE id=?', (oid,)).fetchone()[0], 3500000)
            self.assertEqual(self.detail(oid)['audit'][-1]['kind'], 'amount_changed')


if __name__ == '__main__':
    unittest.main()

"""Regression coverage for the 2027 approval threshold upgrade."""
import io
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime
from pathlib import Path
from urllib.parse import urlencode
from wsgiref.util import setup_testing_defaults

from procurement import CURRENT_LIMIT, LEGACY_LIMIT, SHANGHAI, application
from seed import seed

BEFORE = datetime(2026, 12, 31, 23, 59, tzinfo=SHANGHAI)
AFTER = datetime(2027, 1, 1, 0, 0, tzinfo=SHANGHAI)

SAVED_RECORDS = {
    'users': 'id,department',
    'roles': 'user_id,role',
    'orders': 'id,title,supplier,amount_cents,department,requester,status,version',
    'events': 'id,order_id,kind,actor,happened_at,version',
    'order_versions': 'order_id,version,amount_cents',
    'operations': 'order_id,actor,op_id,payload',
}


def saved_records(database):
    """What the old service stored, row by row, in the order it was stored."""
    with closing(sqlite3.connect(database)) as db:
        return {table: db.execute(f'SELECT {columns} FROM {table} ORDER BY rowid').fetchall()
                for table, columns in SAVED_RECORDS.items()}


class ServiceCase(unittest.TestCase):
    def build(self, database=None, clock=AFTER):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = database or Path(directory.name) / 'orders.db'
        if database is None:
            seed(self.db)
        self.at = clock
        self.order = None

    def handoff(self):
        copy = Path(tempfile.mkdtemp()).joinpath('h.sqlite3')
        Path(__file__).with_name('handoff.sqlite3').copy(copy)
        self.build(copy)
        return saved_records(copy)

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


class UpgradeTests(ServiceCase):
    def test_handoff_database_upgrades_in_place(self):
        self.handoff()
        self.assertEqual({oid: self.detail(oid)['threshold_cents'] for oid in (101, 102, 103, 104, 105, 108, 109)},
                         {oid: LEGACY_LIMIT for oid in (101, 102, 103, 104, 105, 108, 109)})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0], 21)
            # 101 was stored without a revision row and at revision 0; the upgrade reports that gap
            # instead of inventing an amount for a revision nobody recorded.
            self.assertEqual(db.execute('SELECT version FROM orders WHERE id=101').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT * FROM order_versions WHERE order_id=101').fetchall(), [])
            self.assertEqual(db.execute('SELECT kind,actor FROM events WHERE order_id=104 ORDER BY id').fetchall(),
                             [('created', 'lin'), ('submitted', 'lin'), ('department_approved', 'chen')])
        again = self.detail(102)['threshold_cents']
        self.assertEqual(again, LEGACY_LIMIT)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM order_versions').fetchone()[0], 12)

    def test_inflight_legacy_order_keeps_old_threshold(self):
        self.handoff()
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
        self.handoff()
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
        self.handoff()
        self.assertIn('适用审批门槛 50000 元', self.request('lin', '/orders/105')[2].decode())
        self.assertIn('适用审批门槛 30000 元', self.request('lin', '/orders/107')[2].decode())

    def test_legacy_client_still_blocked_after_revision(self):
        self.handoff()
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
        self.handoff()
        path = self.create(1_500_000)
        oid = int(path.rsplit('/', 1)[1])
        self.request('lin', path + '/submit', 'POST')
        self.request('lin', path + '/amount', 'POST', {'amount_cents': '3500000', 'version': '1'})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=? ORDER BY version',
                                        (oid,)).fetchall(), [(0, 1500000), (1, 1500000), (2, 3500000)])
            self.assertEqual(db.execute('SELECT amount_cents FROM orders WHERE id=?', (oid,)).fetchone()[0], 3500000)
            self.assertEqual(self.detail(oid)['audit'][-1]['kind'], 'amount_changed')


class HistoricalRecordTests(ServiceCase):
    """Saved orders, revisions, events and replay records are history: the upgrade may add, not repair."""

    def test_first_open_leaves_every_saved_record_intact(self):
        before = self.handoff()
        for oid in (101, 102, 103, 104, 105, 106, 107, 108, 109):
            self.assertEqual(self.detail(oid)['id'], oid)
            self.assertEqual(self.request('lin', f'/orders/{oid}')[0], 200)
        self.assertEqual(self.request('lin', '/api/orders?q=采购')[0], 200)
        self.assertEqual(saved_records(self.db), before)

    def test_restart_repeats_the_migration_without_touching_history(self):
        before = self.handoff()
        self.assertEqual(self.detail(103)['version'], 1)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], 1)
        self.tick(datetime(2028, 6, 1, 8, 30, tzinfo=SHANGHAI))
        for _ in range(3):
            self.assertEqual(self.detail(101)['threshold_cents'], LEGACY_LIMIT)
            self.assertEqual(self.request('lin', '/orders/101')[0], 200)
        self.assertEqual(saved_records(self.db), before)

    def test_absent_amount_revision_is_reported_as_absent(self):
        self.handoff()
        body = self.detail(101)
        self.assertEqual((body['version'], body['status']), (0, 'approved'))
        self.assertEqual([e['version'] for e in body['audit']], [1, 1, 1])
        # A completed legacy order stays read-only; reading or refusing it must not fill the gap.
        self.assertEqual(self.request('lin', '/orders/101/amount', 'POST', {'amount_cents': '8000000', 'version': '0'})[0], 403)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=101').fetchall(), [])

    def test_new_activity_only_appends_to_the_history(self):
        before = self.handoff()
        path = self.create(4_000_000)
        oid = int(path.rsplit('/', 1)[1])
        self.request('lin', path + '/submit', 'POST')
        self.request('lin', path + '/amount', 'POST', {'amount_cents': '9000000', 'version': '1'})
        self.request('chen', path + '/approve', 'POST', {'version': '2'})
        after = saved_records(self.db)
        self.assertEqual([row for row in after['orders'] if row[0] <= 109], before['orders'])
        self.assertEqual(after['events'][:len(before['events'])], before['events'])
        self.assertEqual(after['operations'], before['operations'])
        self.assertEqual(after['order_versions'],
                         before['order_versions'] + [(oid, 0, 4000000), (oid, 1, 4000000), (oid, 2, 9000000)])
        self.assertEqual([e['version'] for e in self.detail(oid)['audit']], [0, 1, 2, 2])

    def test_policy_is_pinned_only_from_a_recorded_moment(self):
        self.handoff()
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute("INSERT INTO orders(id,title,supplier,amount_cents,department,requester,status,version) "
                       "VALUES(120,'无审计起点','成套仪器',4000000,'ops','lin','submitted',1)")
        self.assertEqual(self.detail(120)['threshold_cents'], CURRENT_LIMIT)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(dict(db.execute('SELECT id,policy_limit_cents FROM orders').fetchall()),
                             {101: LEGACY_LIMIT, 102: LEGACY_LIMIT, 103: LEGACY_LIMIT, 104: LEGACY_LIMIT,
                              105: LEGACY_LIMIT, 106: LEGACY_LIMIT, 107: None, 108: LEGACY_LIMIT,
                              109: LEGACY_LIMIT, 120: None})
        self.assertIn('制度在首次提交时确定', self.request('lin', '/orders/120')[2].decode())
        self.assertIn('按首次提交时的制度确定', self.request('lin', '/orders/101')[2].decode())


if __name__ == '__main__':
    unittest.main()

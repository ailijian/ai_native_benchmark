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
from seed import seed

BEFORE = datetime(2026, 12, 31, 23, 59, tzinfo=SHANGHAI)
AFTER = datetime(2027, 1, 1, 0, 0, tzinfo=SHANGHAI)

HANDOFF = Path(__file__).with_name('handoff.sqlite3')
ORDER_FACTS = 'id,title,supplier,amount_cents,department,requester,status,version'


def copied_handoff():
    return HANDOFF.copy(Path(tempfile.mkdtemp()) / 'h.sqlite3')


def recorded_facts(database):
    """Every row the old system wrote, read back in a stable order."""
    with closing(sqlite3.connect(database)) as db:
        return {
            'orders': db.execute('SELECT ' + ORDER_FACTS + ' FROM orders ORDER BY id').fetchall(),
            'events': db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall(),
            'order_versions': db.execute('SELECT order_id,version,amount_cents FROM order_versions ORDER BY order_id,version').fetchall(),
            'operations': db.execute('SELECT order_id,actor,op_id,payload FROM operations ORDER BY order_id,actor,op_id').fetchall(),
        }


class UpgradeTests(unittest.TestCase):
    def build(self, database=None, clock=AFTER):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = database or Path(directory.name) / 'orders.db'
        if database is None:
            seed(self.db)
        self.at = clock
        self.order = None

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
        # A gap between an old order row and its audit trail is a historical fact, not damage to repair.
        self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'))
        self.assertEqual({oid: self.detail(oid)['threshold_cents'] for oid in (101, 102, 103, 104, 105, 108, 109)},
                         {oid: LEGACY_LIMIT for oid in (101, 102, 103, 104, 105, 108, 109)})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0], 21)
            self.assertEqual(db.execute('SELECT version FROM orders WHERE id=101').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT * FROM order_versions WHERE order_id=101').fetchall(), [])
            self.assertEqual(db.execute('SELECT kind,actor FROM events WHERE order_id=104 ORDER BY id').fetchall(),
                             [('created', 'lin'), ('submitted', 'lin'), ('department_approved', 'chen')])
        again = self.detail(102)['threshold_cents']
        self.assertEqual(again, LEGACY_LIMIT)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM order_versions').fetchone()[0], 12)

    def test_inflight_legacy_order_keeps_old_threshold(self):
        self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'))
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
        self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'))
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
        self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'))
        self.assertIn('适用审批门槛 50000 元', self.request('lin', '/orders/105')[2].decode())
        self.assertIn('适用审批门槛 30000 元', self.request('lin', '/orders/107')[2].decode())

    def test_legacy_client_still_blocked_after_revision(self):
        self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'))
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
        self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'))
        path = self.create(1_500_000)
        oid = int(path.rsplit('/', 1)[1])
        self.request('lin', path + '/submit', 'POST')
        self.request('lin', path + '/amount', 'POST', {'amount_cents': '3500000', 'version': '1'})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=? ORDER BY version',
                                        (oid,)).fetchall(), [(0, 1500000), (1, 1500000), (2, 3500000)])
            self.assertEqual(db.execute('SELECT amount_cents FROM orders WHERE id=?', (oid,)).fetchone()[0], 3500000)
            self.assertEqual(self.detail(oid)['audit'][-1]['kind'], 'amount_changed')

    def test_handoff_facts_survive_the_first_open(self):
        database = copied_handoff()
        self.build(database)
        before = recorded_facts(database)
        self.assertEqual(before, recorded_facts(HANDOFF))
        for oid in (101, 102, 103, 104, 105, 106, 107, 108, 109):
            self.assertEqual(self.request('lin', f'/orders/{oid}')[0], 200)
            self.assertEqual(self.request('lin', f'/api/orders/{oid}')[0], 200)
        self.assertEqual(recorded_facts(database), before)

    def test_restart_leaves_handed_over_history_alone(self):
        database = copied_handoff()
        self.build(database)
        before = recorded_facts(database)
        self.assertEqual(self.detail(101)['version'], 0)
        self.build(database, clock=datetime(2028, 6, 1, tzinfo=SHANGHAI))
        body = self.detail(101)
        self.assertEqual((body['amount_cents'], body['threshold_cents'], len(body['audit'])), (7850000, LEGACY_LIMIT, 3))
        self.assertEqual(recorded_facts(database), before)
        with closing(sqlite3.connect(database)) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], 1)
            self.assertEqual(db.execute('SELECT policy_limit_cents FROM orders WHERE id=101').fetchone()[0], LEGACY_LIMIT)

    def test_contradictory_legacy_rows_are_kept_rather_than_repaired(self):
        database = copied_handoff()
        self.build(database)
        with closing(sqlite3.connect(database)) as db, db:
            db.execute('INSERT INTO orders(id,title,supplier,amount_cents,department,requester,status,version) '
                       "VALUES(110,'旧不一致单','外部存档',6600000,'ops','lin','approved',0)")
            db.execute('INSERT INTO order_versions VALUES(110,1,5900000)')
            for event_id, kind, actor, at, version in (
                    (901, 'submitted', 'lin', '2026-05-04 10:00:00', 1),
                    (902, 'amount_changed', 'lin', '2026-05-05 10:00:00', 2),
                    (903, 'department_approved', 'chen', '2026-05-06 10:00:00', 2),
                    (904, 'finance_approved', 'mei', '2026-05-07 10:00:00', 3)):
                db.execute('INSERT INTO events(id,order_id,kind,actor,happened_at,version) VALUES(?,?,?,?,?,?)',
                           (event_id, 110, kind, actor, at, version))
        before = recorded_facts(database)
        body = self.detail(110)
        self.assertEqual((body['version'], body['amount_cents'], body['threshold_cents']), (0, 6600000, LEGACY_LIMIT))
        self.assertEqual([e['version'] for e in body['audit']], [1, 2, 2, 3])
        with closing(sqlite3.connect(database)) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=110 ORDER BY version').fetchall(),
                             [(1, 5900000)])
        self.assertEqual(recorded_facts(database), before)


if __name__ == '__main__':
    unittest.main()

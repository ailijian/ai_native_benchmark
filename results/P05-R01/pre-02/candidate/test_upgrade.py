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
        self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'))
        self.assertEqual({oid: self.detail(oid)['threshold_cents'] for oid in (101, 102, 103, 104, 105, 108, 109)},
                         {oid: LEGACY_LIMIT for oid in (101, 102, 103, 104, 105, 108, 109)})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0], 21)
            # 101 was handed over with audit at revision 1, no stored revision and orders.version 0;
            # the upgrade reads that as history and leaves every field as recorded.
            self.assertEqual(db.execute('SELECT version FROM orders WHERE id=101').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT * FROM order_versions WHERE order_id=101').fetchall(), [])
            self.assertEqual(db.execute('SELECT kind,actor FROM events WHERE order_id=104 ORDER BY id').fetchall(),
                             [('created', 'lin'), ('submitted', 'lin'), ('department_approved', 'chen')])
        again = self.detail(102)['threshold_cents']
        self.assertEqual(again, LEGACY_LIMIT)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM order_versions').fetchone()[0], 12)

    LEGACY_ORDER_COLUMNS = 'id,title,supplier,amount_cents,department,requester,status,version'

    def history(self):
        """Every handed-over fact the upgrade must never invent, drop or rewrite."""
        with closing(sqlite3.connect(self.db)) as db:
            return {table: db.execute(query).fetchall() for table, query in (
                ('orders', f'SELECT {self.LEGACY_ORDER_COLUMNS} FROM orders ORDER BY id'),
                ('events', 'SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id'),
                ('order_versions', 'SELECT order_id,version,amount_cents FROM order_versions ORDER BY order_id,version'),
                ('operations', 'SELECT order_id,actor,op_id,payload FROM operations ORDER BY order_id,actor,op_id'))}

    def plant_inconsistent_legacy_order(self):
        """An order whose revisions, audit and recorded successful request disagree, as found in the archive."""
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute("INSERT INTO orders VALUES(201,'旧存档单据','成套仪器',6000000,'ops','lin','finance_pending',3)")
            db.execute('INSERT INTO order_versions VALUES(201,1,6000000)')
            for kind, actor, version in (('created', 'lin', 1), ('submitted', 'lin', 1), ('department_approved', 'chen', 2)):
                db.execute('INSERT INTO events(order_id,kind,actor,happened_at,version) VALUES(?,?,?,?,?)',
                           (201, kind, actor, '2026-09-01 08:00:00', version))
            db.execute("INSERT INTO operations VALUES(201,'lin','legacy-submit','[\"submit\", {}]')")

    def handoff(self):
        return Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3')

    def test_upgrade_preserves_handed_over_history(self):
        self.build(self.handoff())
        self.plant_inconsistent_legacy_order()
        before = self.history()

        first = self.detail(101)  # first open migrates the legacy database
        self.tick(BEFORE)         # a later restart at another clock must not re-derive the past
        restart = self.detail(101)

        self.assertEqual((first['threshold_cents'], restart['threshold_cents']), (LEGACY_LIMIT, LEGACY_LIMIT))
        self.assertEqual(restart, first)
        self.assertEqual(self.history(), before)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], 1)
            self.assertEqual(db.execute('SELECT version FROM orders WHERE id IN (101,201)').fetchall(), [(0,), (3,)])
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=201').fetchall(),
                             [(1, 6000000)])
        self.assertEqual(self.detail(201)['audit'][-1]['version'], 2)

        replay = self.request('lin', '/orders/201/submit', 'POST', {'op_id': 'legacy-submit'})
        self.assertEqual((replay[0], replay[1]['Location']), (303, '/orders/201'))
        self.assertEqual(self.request('lin', '/orders/201/submit', 'POST', {'op_id': 'legacy-submit', 'version': '9'})[0], 409)
        self.assertEqual(self.history(), before)

    def test_new_work_does_not_backfill_legacy_revisions(self):
        self.build(self.handoff())
        self.detail(101)
        path = self.create(2_000_000)
        oid = int(path.rsplit('/', 1)[1])
        self.request('lin', path + '/submit', 'POST')
        self.request('lin', path + '/amount', 'POST', {'amount_cents': '9000000', 'version': '1'})
        self.request('lin', '/orders/103/amount', 'POST', {'amount_cents': '9000000', 'version': '1'})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT * FROM order_versions WHERE order_id=101').fetchall(), [])
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=103 ORDER BY version').fetchall(),
                             [(1, 8400000), (2, 9000000)])
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=? ORDER BY version',
                                        (oid,)).fetchall(), [(0, 2000000), (1, 2000000), (2, 9000000)])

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


if __name__ == '__main__':
    unittest.main()

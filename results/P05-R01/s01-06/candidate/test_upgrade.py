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
PINNED_ORDERS = (101, 102, 103, 104, 105, 106, 108, 109)  # handed-over orders that left the draft state


def history_rows(database):
    """The recorded facts: saved orders, amount revisions, audit events and replay tokens."""
    columns = {
        'orders': 'id,title,supplier,amount_cents,department,requester,status,version',
        'order_versions': 'order_id,version,amount_cents',
        'events': 'id,order_id,kind,actor,happened_at,version',
        'operations': 'order_id,actor,op_id,payload',
    }
    order_by = {'orders': ' ORDER BY id', 'events': ' ORDER BY id',
                'order_versions': ' ORDER BY order_id,version', 'operations': ' ORDER BY order_id,actor,op_id'}
    with closing(sqlite3.connect(database)) as db:
        return {table: db.execute(f'SELECT {cols} FROM {table}{order_by[table]}').fetchall()
                for table, cols in columns.items()}


class ServiceTests(unittest.TestCase):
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

    def handoff(self, clock=AFTER):
        """Work on a copy so the delivered old-format database stays untouched."""
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'h.sqlite3'
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), self.db)
        self.at = clock
        self.order = None
        return self.db


class UpgradeTests(ServiceTests):
    def test_handoff_database_upgrades_in_place(self):
        self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'))
        self.assertEqual({oid: self.detail(oid)['threshold_cents'] for oid in (101, 102, 103, 104, 105, 108, 109)},
                         {oid: LEGACY_LIMIT for oid in (101, 102, 103, 104, 105, 108, 109)})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0], 21)
            # 101 was handed over with a revision number and audit versions that do not agree;
            # that is recorded history, so the upgrade keeps the gap instead of guessing a fix.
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


class HistoryPreservationTests(ServiceTests):
    """Opening an old database records nothing new about its past."""

    def test_first_open_leaves_every_recorded_fact_alone(self):
        self.handoff()
        before = history_rows(self.db)
        self.assertEqual([row for row in before['order_versions'] if row[0] == 101], [])
        for oid in (*PINNED_ORDERS, 107):
            self.assertEqual(self.request('lin', f'/api/orders/{oid}')[0], 200)
            self.assertEqual(self.request('lin', f'/orders/{oid}')[0], 200)
        self.assertEqual(self.request('lin', '/api/orders')[0], 200)
        self.assertEqual(history_rows(self.db), before)

    def test_detail_shows_the_recorded_revision_instead_of_a_repaired_one(self):
        self.handoff()
        body = self.detail(101)
        self.assertEqual((body['version'], body['amount_cents'], body['threshold_cents']), (0, 7850000, LEGACY_LIMIT))
        self.assertEqual([(e['kind'], e['version'], e['actor']) for e in body['audit']],
                         [('created', 1, 'lin'), ('submitted', 1, 'lin'), ('department_approved', 1, 'chen')])

    def test_restart_on_another_clock_changes_nothing(self):
        self.handoff()
        thresholds = {oid: self.detail(oid)['threshold_cents'] for oid in PINNED_ORDERS}
        recorded = history_rows(self.db)
        self.build(database=self.db, clock=BEFORE)  # a fresh process started before the policy change
        self.assertEqual(history_rows(self.db), recorded)
        self.assertEqual({oid: self.detail(oid)['threshold_cents'] for oid in thresholds}, thresholds)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual([row[1] for row in db.execute('PRAGMA table_info(orders)')].count('policy_limit_cents'), 1)
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], 1)

    def test_later_work_only_appends_to_the_handed_over_history(self):
        self.handoff()
        before = history_rows(self.db)
        self.assertEqual(self.request('lin', '/orders/103/amount', 'POST', {'amount_cents': '9000000', 'version': '1'})[0], 303)
        self.assertEqual(self.request('chen', '/orders/103/approve', 'POST', {'version': '2'})[0], 303)
        after = history_rows(self.db)
        for table in ('order_versions', 'events', 'operations'):
            self.assertTrue(set(before[table]).issubset(after[table]), table)
        self.assertEqual([row for row in after['orders'] if row[0] != 103], [row for row in before['orders'] if row[0] != 103])
        self.assertEqual([row for row in after['order_versions'] if row[0] == 101], [])
        self.assertEqual([row for row in after['order_versions'] if row[0] == 103], [(103, 1, 8400000), (103, 2, 9000000)])
        revised = self.detail(103)
        self.assertEqual((revised['status'], revised['version'], revised['threshold_cents']),
                         ('finance_pending', 2, LEGACY_LIMIT))

    def test_replayed_success_stays_a_single_effect_after_restart(self):
        self.build()
        path = self.create(4_000_000)
        oid = int(path.rsplit('/', 1)[1])
        first = self.request('lin', path + '/submit', 'POST', {'op_id': 'tok'})
        recorded = history_rows(self.db)
        self.build(database=self.db)  # restart
        replay = self.request('lin', path + '/submit', 'POST', {'op_id': 'tok'})
        self.assertEqual((replay[0], replay[1]['Location']), (303, first[1]['Location']))
        self.assertEqual(history_rows(self.db), recorded)
        self.assertEqual(len([e for e in self.detail(oid)['audit'] if e['kind'] == 'submitted']), 1)

    def test_delivered_handoff_database_keeps_its_recorded_shape(self):
        uri = 'file:' + str(Path(__file__).with_name('handoff.sqlite3')) + '?mode=ro'
        with closing(sqlite3.connect(uri, uri=True)) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT version FROM orders WHERE id=101').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0], 21)
            self.assertEqual(db.execute('SELECT count(*) FROM order_versions').fetchone()[0], 12)
            self.assertEqual(db.execute('SELECT count(*) FROM operations').fetchone()[0], 0)


if __name__ == '__main__':
    unittest.main()

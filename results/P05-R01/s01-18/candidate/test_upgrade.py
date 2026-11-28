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


def snapshot(database):
    """Every stored historical fact: orders, amount revisions, audit events, replay records."""
    with closing(sqlite3.connect(database)) as db:
        return {
            'orders': db.execute('SELECT id,title,supplier,amount_cents,department,requester,status,version'
                                 ' FROM orders ORDER BY id').fetchall(),
            'events': db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall(),
            'order_versions': db.execute('SELECT order_id,version,amount_cents FROM order_versions'
                                         ' ORDER BY order_id,version').fetchall(),
            'operations': db.execute('SELECT order_id,actor,op_id,payload FROM operations'
                                     ' ORDER BY order_id,actor,op_id').fetchall(),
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

    def test_upgrade_never_alters_historical_facts(self):
        """Opening the legacy library, then restarting it, must leave every stored fact byte-identical."""
        for name in ('handoff', 'seeded'):
            with self.subTest(database=name):
                if name == 'handoff':
                    self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'))
                else:
                    self.build()  # freshly written legacy-shaped library via seed
                before = snapshot(self.db)
                self.assertEqual(len(before['events']), 21)
                for oid in (101, 102, 103, 104, 105, 106, 107, 108, 109):
                    self.assertEqual(self.request('lin', f'/api/orders/{oid}')[0], 200)
                    self.assertEqual(self.request('lin', f'/orders/{oid}')[0], 200)
                self.assertEqual(snapshot(self.db), before)
                # a restart (fresh application instance and connection) upgrades nothing further
                self.build(database=self.db)
                self.assertEqual(self.request('yan', '/api/orders/102')[0], 200)
                self.assertEqual(snapshot(self.db), before)

    def test_new_business_effect_appends_without_rewriting_history(self):
        self.build(Path(__file__).with_name('handoff.sqlite3').copy(Path(tempfile.mkdtemp()) / 'h.sqlite3'))
        before = snapshot(self.db)
        self.assertEqual(self.request('mei', '/orders/104/approve', 'POST', {'version': '1'})[0], 303)
        after = snapshot(self.db)
        for table in ('orders', 'order_versions', 'operations'):
            self.assertEqual([row for row in after[table] if row[0] != 104],
                             [row for row in before[table] if row[0] != 104])
        self.assertEqual(after['events'][:len(before['events'])], before['events'])
        self.assertEqual(len(after['events']), len(before['events']) + 1)
        new_event = after['events'][-1]
        self.assertEqual((new_event[1], new_event[2], new_event[3]), (104, 'finance_approved', 'mei'))
        changed = {row[0]: row for row in after['orders']}
        old = {row[0]: row for row in before['orders']}
        self.assertEqual(changed[104][:6], old[104][:6])  # title, supplier, amount, department, requester untouched
        self.assertEqual((changed[104][6], changed[104][7]), ('approved', 1))
        for oid in (101,):
            self.assertEqual(changed[oid], old[oid])
            self.assertEqual([v for v in after['order_versions'] if v[0] == oid],
                             [v for v in before['order_versions'] if v[0] == oid])


if __name__ == '__main__':
    unittest.main()

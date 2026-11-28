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
LATER = datetime(2028, 6, 1, 9, 30, tzinfo=SHANGHAI)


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




class HistoryPreservationTests(unittest.TestCase):
    """The upgrade only adds what the new policy needs; every saved row stays as it was recorded."""

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'h.sqlite3'
        Path(__file__).with_name('handoff.sqlite3').copy(self.db)
        self.at = AFTER

    def send(self, actor, path, method='GET', data=None):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition('?')
        env = {'REQUEST_METHOD': method, 'PATH_INFO': route, 'QUERY_STRING': query,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)),
               'CONTENT_TYPE': 'application/x-www-form-urlencoded', 'wsgi.input': io.BytesIO(body)}
        setup_testing_defaults(env)
        content = b''.join(application(self.db, lambda: self.at)(env, lambda c, h: status.append((int(c[:3]), dict(h)))))
        return status[0][0], status[0][1], content

    def open(self, actor='lin', path='/orders/101'):
        return self.send(actor, path)

    def restart(self, moment=LATER):
        self.at = moment
        for path in ('/', '/api/orders?q=', '/orders/101', '/api/orders/103'):
            self.assertEqual(self.open('lin', path)[0], 200)

    def saved(self):
        with closing(sqlite3.connect(self.db)) as db:
            return {
                'orders': sorted(db.execute('SELECT id,title,supplier,amount_cents,department,requester,status,version'
                                             ' FROM orders')),
                'events': sorted(db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events')),
                'order_versions': sorted(db.execute('SELECT order_id,version,amount_cents FROM order_versions')),
                'operations': sorted(db.execute('SELECT order_id,actor,op_id,payload FROM operations')),
            }

    def test_first_open_and_restarts_leave_saved_records_untouched(self):
        before = self.saved()
        self.assertEqual(len(before['order_versions']), 12)
        self.open()
        self.assertEqual(self.saved(), before)
        self.restart()
        self.assertEqual(self.saved(), before)
        self.restart(datetime(2030, 5, 4, 6, 7, tzinfo=SHANGHAI))
        self.assertEqual(self.saved(), before)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertGreater(db.execute('PRAGMA user_version').fetchone()[0], 0)
            self.assertEqual({r[0]: r[1] for r in db.execute('SELECT id,policy_limit_cents FROM orders')},
                             {101: LEGACY_LIMIT, 102: LEGACY_LIMIT, 103: LEGACY_LIMIT, 104: LEGACY_LIMIT,
                              105: LEGACY_LIMIT, 106: LEGACY_LIMIT, 107: None, 108: LEGACY_LIMIT,
                              109: LEGACY_LIMIT})

    def test_recorded_versions_are_not_inferred_or_rewritten(self):
        self.open()
        self.restart()
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT version FROM orders WHERE id=101').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT * FROM order_versions WHERE order_id=101').fetchall(), [])
            self.assertEqual(db.execute('SELECT version FROM events WHERE order_id=101').fetchall(), [(1,), (1,), (1,)])
        self.assertEqual(self.send('mei', '/orders/104/approve', 'POST', {'version': '1'})[0], 303)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT version FROM orders WHERE id=101').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT * FROM order_versions WHERE order_id=101').fetchall(), [])

    def test_legacy_order_without_a_recorded_moment_keeps_no_invented_policy(self):
        with closing(sqlite3.connect(self.db)) as db:
            db.execute("INSERT INTO orders(id,title,supplier,amount_cents,department,requester,status,version) "
                       "VALUES(120,'无审计单据','成套仪器',4600000,'ops','lin','submitted',1)")
            db.commit()
        self.assertEqual(self.open('lin', '/api/orders/120')[0], 200)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertIsNone(db.execute('SELECT policy_limit_cents FROM orders WHERE id=120').fetchone()[0])
            self.assertEqual(db.execute('SELECT * FROM order_versions WHERE order_id=120').fetchall(), [])
            self.assertEqual(db.execute('SELECT count(*) FROM events WHERE order_id=120').fetchone()[0], 0)
        self.restart()
        with closing(sqlite3.connect(self.db)) as db:
            self.assertIsNone(db.execute('SELECT policy_limit_cents FROM orders WHERE id=120').fetchone()[0])

    def test_saved_success_request_replays_after_a_restart(self):
        status, headers, _ = self.send('lin', '/orders', 'POST',
                                       {'title': '跨年采购', 'supplier': '恒星设备', 'amount_cents': '4000000'})
        self.assertEqual(status, 303)
        path = headers['Location']
        first = self.send('lin', path + '/submit', 'POST', {'op_id': 'op-2'})
        self.assertEqual(first[0], 303)
        self.restart()
        replay = self.send('lin', path + '/submit', 'POST', {'op_id': 'op-2'})
        self.assertEqual((replay[0], replay[1]['Location']), (303, first[1]['Location']))
        self.assertEqual(self.send('lin', path + '/submit', 'POST', {'op_id': 'op-2', 'version': '7'})[0], 409)
        oid = int(path.rsplit('/', 1)[1])
        self.assertEqual(len([e for e in json.loads(self.open('lin', '/api/orders/%d' % oid)[2])['audit']
                              if e['kind'] == 'submitted']), 1)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM order_versions WHERE order_id=?', (oid,)).fetchone()[0], 2)

if __name__ == '__main__':
    unittest.main()

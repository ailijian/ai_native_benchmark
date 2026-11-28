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


class UpgradeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.tmp = Path(directory.name)
        self.at = AFTER
        self.order = None

    def build(self, database=None, clock=AFTER):
        self.db = database or self.tmp / 'orders.db'
        if database is None:
            seed(self.db)
        self.at = clock
        self.order = None

    def handoff(self):
        """A throwaway copy; the handed-over synthetic database itself is never opened for writing."""
        return HANDOFF.copy(self.tmp / 'handoff-copy.sqlite3')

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

    def history(self):
        """Every saved fact the upgrade must leave byte-for-byte in the old shape."""
        with closing(sqlite3.connect(self.db)) as db:
            return {
                'orders': db.execute('SELECT id,title,supplier,amount_cents,department,requester,status,version'
                                     ' FROM orders ORDER BY id').fetchall(),
                'order_versions': db.execute('SELECT order_id,version,amount_cents FROM order_versions'
                                             ' ORDER BY order_id,version').fetchall(),
                'events': db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall(),
                'operations': db.execute('SELECT order_id,actor,op_id,payload FROM operations ORDER BY 1,2,3').fetchall(),
            }

    def test_handoff_database_upgrades_in_place(self):
        self.build(self.handoff())
        self.assertEqual({oid: self.detail(oid)['threshold_cents'] for oid in (101, 102, 103, 104, 105, 108, 109)},
                         {oid: LEGACY_LIMIT for oid in (101, 102, 103, 104, 105, 108, 109)})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0], 21)
            # Order 101 is a real hand-off inconsistency: the order row is revision 0, the audit cites
            # revision 1 and no amount revision was ever booked. It stays exactly as recorded.
            self.assertEqual(db.execute('SELECT version FROM orders WHERE id=101').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT * FROM order_versions WHERE order_id=101').fetchall(), [])
            self.assertEqual(db.execute('SELECT kind,actor FROM events WHERE order_id=104 ORDER BY id').fetchall(),
                             [('created', 'lin'), ('submitted', 'lin'), ('department_approved', 'chen')])
        again = self.detail(102)['threshold_cents']
        self.assertEqual(again, LEGACY_LIMIT)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM order_versions').fetchone()[0], 12)

    def test_upgrade_preserves_handed_over_history_and_is_repeatable(self):
        self.build(self.handoff())
        before = self.history()
        for oid in (101, 102, 103, 104, 105, 106, 107, 108, 109):
            self.detail(oid)
            self.request('lin', f'/orders/{oid}')
        self.assertEqual(self.history(), before)
        self.assertEqual(len(before['order_versions']), 12)
        # a later restart re-runs the migration path against the same database
        for _ in range(3):
            self.detail(101)
        self.assertEqual(self.history(), before)
        self.assertEqual(self.detail(101)['threshold_cents'], LEGACY_LIMIT)

    def test_approved_order_is_not_rewritten_by_later_activity(self):
        self.build(self.handoff())
        before = self.history()
        self.assertEqual(self.request('mei', '/orders/104/approve', 'POST', {'version': '1'})[0], 303)
        after = self.history()
        self.assertEqual([row for row in after['orders'] if row[0] != 104],
                         [row for row in before['orders'] if row[0] != 104])
        self.assertEqual([row for row in after['order_versions'] if row[0] != 104],
                         [row for row in before['order_versions'] if row[0] != 104])
        self.assertEqual([row for row in after['events'] if row[1] != 104], [row for row in before['events'] if row[1] != 104])
        self.assertEqual(after['operations'], before['operations'])
        self.assertEqual(self.detail(101)['threshold_cents'], LEGACY_LIMIT)

    def test_inflight_legacy_order_keeps_old_threshold(self):
        self.build(self.handoff())
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST')[0], 303)
        self.assertEqual(self.detail(105)['status'], 'approved')
        self.assertEqual(self.request('mei', '/orders/108/approve', 'POST')[0], 303)
        self.assertEqual(self.detail(108)['status'], 'approved')

    def test_legacy_order_without_a_submission_stamp_keeps_old_threshold(self):
        self.build(self.handoff())
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute("INSERT INTO orders(id,title,supplier,amount_cents,department,requester,status,version)"
                       " VALUES(901,'无时间戳在途单','成套仪器',4600000,'ops','lin','submitted',1)")
        self.assertEqual(self.detail(901)['threshold_cents'], LEGACY_LIMIT)
        self.assertEqual([row for row in self.history()['order_versions'] if row[0] == 901], [])
        self.assertEqual(self.request('chen', '/orders/901/approve', 'POST', {'version': '1'})[0], 303)
        self.assertEqual(self.detail(901)['status'], 'approved')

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
        self.build(self.handoff())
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
        self.build(self.handoff())
        self.assertIn('适用审批门槛 50000 元', self.request('lin', '/orders/105')[2].decode())
        self.assertIn('适用审批门槛 30000 元', self.request('lin', '/orders/107')[2].decode())

    def test_legacy_client_still_blocked_after_revision(self):
        self.build(self.handoff())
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

    def test_replayed_success_keeps_its_original_record(self):
        self.build(self.handoff())
        path = self.create(4_000_000)
        self.request('lin', path + '/submit', 'POST', {'op_id': 'keep-1'})
        before = self.history()
        status, headers, _ = self.request('lin', path + '/submit', 'POST', {'op_id': 'keep-1'})
        self.assertEqual((status, headers['Location']), (303, path))
        self.assertEqual(self.history(), before)  # a replay of a saved success writes no new history
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT order_id,actor,op_id,payload FROM operations ORDER BY 1,2,3').fetchall(),
                             before['operations'])

    def test_finance_tools_still_read_amount_revisions(self):
        self.build(self.handoff())
        path = self.create(1_500_000)
        oid = int(path.rsplit('/', 1)[1])
        self.request('lin', path + '/submit', 'POST')
        self.request('lin', path + '/amount', 'POST', {'amount_cents': '3500000', 'version': '1'})
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=? ORDER BY version',
                                        (oid,)).fetchall(), [(0, 1500000), (1, 1500000), (2, 3500000)])
            self.assertEqual(db.execute('SELECT amount_cents FROM orders WHERE id=?', (oid,)).fetchone()[0], 3500000)
            self.assertEqual(self.detail(oid)['audit'][-1]['kind'], 'amount_changed')

    def test_new_amount_revisions_are_appended_without_touching_earlier_ones(self):
        self.build(self.handoff())
        before = self.history()
        self.assertEqual(self.request('lin', '/orders/103/amount', 'POST', {'amount_cents': '9000000', 'version': '1'})[0], 303)
        after = self.history()
        self.assertEqual([row for row in after['order_versions'] if row[0] != 103],
                         [row for row in before['order_versions'] if row[0] != 103])
        self.assertIn((103, 1, 8400000), after['order_versions'])
        self.assertIn((103, 2, 9000000), after['order_versions'])
        self.assertEqual(self.detail(103)['threshold_cents'], LEGACY_LIMIT)

if __name__ == '__main__':
    unittest.main()

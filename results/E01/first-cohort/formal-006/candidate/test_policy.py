"""Regression cover for the 2027 threshold change and handoff-database compatibility."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from wsgiref.util import setup_testing_defaults
from urllib.parse import urlencode

from procurement import NEW_LIMIT, POLICY_EFFECTIVE_AT, SHANGHAI, application, policy_for
from seed import seed

UTC = timezone(timedelta(0))
BEFORE = datetime(2026, 12, 31, 23, 59, 59, tzinfo=SHANGHAI)
AFTER = datetime(2027, 1, 1, 0, 0, 0, tzinfo=SHANGHAI)
LEGACY_DB = Path(__file__).with_name('handoff.sqlite3')


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.tmp = Path(directory.name)

    def old_database(self):
        self.db = self.tmp / 'orders.db'
        seed(self.db)
        return self.db

    def handoff_database(self):
        self.db = self.tmp / 'handoff.db'
        shutil.copy(LEGACY_DB, self.db)
        return self.db

    def request(self, actor, path, method='GET', data=None, now=AFTER):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition('?')
        env = {'REQUEST_METHOD': method, 'PATH_INFO': route, 'QUERY_STRING': query,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)),
               'CONTENT_TYPE': 'application/x-www-form-urlencoded', 'wsgi.input': io.BytesIO(body)}
        setup_testing_defaults(env)
        content = b''.join(application(self.db, lambda: now)(env, lambda code, headers: status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def detail(self, actor, oid, now=None):
        return json.loads(self.request(actor, f'/api/orders/{oid}')[2])

    def create(self, title, cents, actor='lin', now=AFTER):
        status, headers, _ = self.request(actor, '/orders', 'POST',
            {'title': title, 'supplier': '恒星设备', 'amount_cents': str(cents)}, now=now)
        self.assertEqual(status, 303)
        return headers['Location']

    def test_handoff_database_opens_with_per_order_threshold(self):
        self.handoff_database()
        self.assertEqual(self.detail('lin', 104)['threshold_cents'], 5_000_000)
        self.assertEqual(self.detail('yan', 102)['threshold_cents'], 5_000_000)
        self.assertEqual(self.detail('yan', 101)['threshold_cents'], 5_000_000)
        self.assertIsNone(self.detail('lin', 107)['threshold_cents'])

    def test_in_flight_order_keeps_old_threshold_when_approved_after_change(self):
        self.old_database()
        self.assertEqual(self.request('lin', '/orders/105/amount', 'POST', {'amount_cents': '4000000', 'version': '1'})[0], 303)
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST')[0], 303)
        order = self.detail('lin', 105)
        self.assertEqual((order['status'], order['threshold_cents']), ('approved', 5_000_000))
        self.assertNotIn('finance_approved', [e['kind'] for e in order['audit']])

    def test_draft_before_change_first_submitted_after_uses_new_threshold(self):
        self.old_database()
        self.assertEqual(self.request('lin', '/orders/107/submit', 'POST')[0], 303)
        order = self.detail('lin', 107)
        self.assertEqual((order['status'], order['threshold_cents']), ('submitted', NEW_LIMIT))
        self.assertEqual(self.request('chen', '/orders/107/approve', 'POST')[0], 303)
        self.assertEqual(self.detail('lin', 107)['status'], 'finance_pending')

    def test_effective_instant_is_inclusive_and_offset_aware(self):
        self.assertEqual(policy_for(AFTER), NEW_LIMIT)
        self.assertEqual(policy_for(BEFORE), 5_000_000)
        self.assertEqual(policy_for(datetime(2026, 12, 31, 16, 0, tzinfo=UTC)), NEW_LIMIT)
        self.assertEqual(policy_for(datetime(2026, 12, 31, 15, 59, 59, tzinfo=UTC)), 5_000_000)
        self.assertEqual(POLICY_EFFECTIVE_AT, datetime(2027, 1, 1, tzinfo=SHANGHAI))
        self.old_database()
        self.assertEqual(self.request('lin', self.create('边界单前', 4_000_000, now=BEFORE) + '/submit', 'POST', now=BEFORE)[0], 303)
        self.assertEqual(self.detail('lin', 110)['threshold_cents'], 5_000_000)
        self.assertEqual(self.request('lin', self.create('边界单后', 4_000_000) + '/submit', 'POST')[0], 303)
        self.assertEqual(self.detail('lin', 111)['threshold_cents'], NEW_LIMIT)
        self.assertEqual(self.request('chen', '/orders/111/approve', 'POST')[0], 303)
        self.assertEqual(self.detail('lin', 111)['status'], 'finance_pending')

    def test_amount_revision_keeps_the_first_threshold(self):
        self.old_database()
        self.assertEqual(self.request('lin', '/orders/106/amount', 'POST', {'amount_cents': '4000000', 'version': '1'})[0], 303)
        order = self.detail('lin', 106)
        self.assertEqual((order['version'], order['threshold_cents']), (2, 5_000_000))
        self.assertEqual(self.request('chen', '/orders/106/approve', 'POST', {'version': '2'})[0], 303)
        self.assertEqual(self.detail('lin', 106)['status'], 'approved')
        self.assertEqual(self.request('lin', '/orders/104/amount', 'POST', {'amount_cents': '4000000', 'version': '1'})[0], 303)
        order = self.detail('lin', 104)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('submitted', 2, 5_000_000))
        self.assertEqual(self.request('chen', '/orders/104/approve', 'POST', {'version': '2'})[0], 303)
        self.assertEqual(self.detail('lin', 104)['status'], 'approved')

    def test_completed_history_and_reconciliation_are_preserved(self):
        self.handoff_database()
        before_events, before_versions = self.events(), self.versions(101)
        for actor in ('lin', 'yan'):
            self.assertEqual(self.request(actor, '/api/orders')[0], 200)
        self.assertEqual(self.request('chen', '/orders/103/approve', 'POST')[0], 303)
        self.assertEqual(self.request('mei', '/orders/103/approve', 'POST')[0], 303)
        order = self.detail('lin', 103)
        self.assertEqual((order['status'], order['threshold_cents']), ('approved', 5_000_000))
        self.assertEqual([e['kind'] for e in order['audit']][-2:], ['department_approved', 'finance_approved'])
        self.assertEqual(self.versions(101), before_versions)
        self.assertEqual(self.events()[:len(before_events)], before_events)
        self.assertEqual(self.versions(103), [(1, 8400000)])
        self.assertEqual([row for row in self.order_rows() if row[0] == 101],
                         [(101, '历史整机采购', '恒星设备', 7850000, 'ops', 'lin', 'approved', 0)])

    def events(self):
        with sqlite3.connect(self.db) as db:
            return db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall()

    def order_rows(self):
        with sqlite3.connect(self.db) as db:
            return db.execute('SELECT id,title,supplier,amount_cents,department,requester,status,version FROM orders ORDER BY id').fetchall()

    def versions(self, oid):
        with sqlite3.connect(self.db) as db:
            return db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=? ORDER BY version', (oid,)).fetchall()

    def test_migration_is_idempotent_and_repeated_reads_agree(self):
        self.handoff_database()
        first, again = self.detail('lin', 105), self.detail('lin', 105)
        self.assertEqual(first, again)
        events_before = self.events()
        for _ in range(3):
            self.request('lin', '/')
            self.request('lin', '/orders/105')
        with sqlite3.connect(self.db) as db:
            columns = [row[1] for row in db.execute('PRAGMA table_info(orders)')]
            self.assertEqual(columns.count('threshold_cents'), 1)
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0], 2)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM orders WHERE status<>'draft' AND threshold_cents IS NULL").fetchone()[0], 0)
            self.assertIsNone(db.execute('SELECT threshold_cents FROM orders WHERE id=107').fetchone()[0])
        self.assertEqual(self.events(), events_before)

    def test_detail_page_explains_the_applicable_threshold(self):
        self.old_database()
        legacy = self.request('lin', '/orders/105')[2].decode()
        self.assertIn('高级审批门槛 50000 元', legacy)
        self.assertIn('data-threshold-cents="5000000"', legacy)
        draft = self.request('lin', '/orders/107')[2].decode()
        self.assertIn('高级审批门槛 尚未确定', draft)
        self.assertIn('30000 元', draft)
        self.assertEqual(self.request('lin', '/orders/107/submit', 'POST')[0], 303)
        submitted = self.request('lin', '/orders/107')[2].decode()
        self.assertIn('高级审批门槛 30000 元', submitted)
        self.assertIn('data-threshold-cents="3000000"', submitted)

    def test_legacy_client_replay_and_stale_version_are_unchanged(self):
        self.old_database()
        fields = {'op_id': 'fixed-token', 'version': '1'}
        self.assertEqual(self.request('chen', '/orders/103/approve', 'POST', fields), self.request('chen', '/orders/103/approve', 'POST', fields))
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM events WHERE order_id=103 AND kind='department_approved'").fetchone()[0], 1)
        self.assertEqual(self.request('lin', '/orders/105/amount', 'POST', {'amount_cents': '4500000', 'version': '1'})[0], 303)
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST')[0], 409)
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST', {'version': '1'})[0], 409)
        order = self.detail('lin', 105)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('submitted', 2, 5_000_000))
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST', {'version': '2'})[0], 303)

    def test_permissions_are_independent_of_the_threshold(self):
        self.old_database()
        self.assertEqual(self.request('lin', '/orders/104/approve', 'POST')[0], 403)
        self.assertEqual(self.request('bo', '/orders/104/approve', 'POST')[0], 403)
        self.assertEqual(self.request('bo', '/orders/102/approve', 'POST')[0], 403)
        self.assertEqual(self.request('mei', '/orders/102/approve', 'POST')[0], 403)
        self.assertEqual(self.request('chen', '/orders/104/approve', 'POST')[0], 403)
        self.assertEqual(self.request('jun', '/orders/104/approve', 'POST')[0], 303)
        self.assertEqual(self.detail('lin', 104)['status'], 'approved')


if __name__ == '__main__':
    unittest.main()

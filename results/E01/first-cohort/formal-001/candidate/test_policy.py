"""Threshold upgrade behaviour: each order keeps the policy of its first successful submit."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from wsgiref.util import setup_testing_defaults
from urllib.parse import urlencode

from procurement import LIMIT, NEW_LIMIT, SHANGHAI, application
from seed import seed

BEFORE = datetime(2026, 12, 31, 23, 59, tzinfo=SHANGHAI)
AFTER = datetime(2027, 1, 1, 0, 0, tzinfo=SHANGHAI)


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        self.now = [AFTER]
        seed(self.db)

    def use_handoff_file(self):
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), self.db)

    def app(self):
        return application(self.db, lambda: self.now[0])

    def request(self, actor, path, method='GET', data=None):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition('?')
        env = {'REQUEST_METHOD': method, 'PATH_INFO': route, 'QUERY_STRING': query,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)),
               'CONTENT_TYPE': 'application/x-www-form-urlencoded', 'wsgi.input': io.BytesIO(body)}
        setup_testing_defaults(env)
        content = b''.join(self.app()(env, lambda code, headers: status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def order(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def columns(self):
        with sqlite3.connect(self.db) as db:
            return db.execute('PRAGMA table_info(orders)').fetchall(), db.execute('PRAGMA user_version').fetchone()[0]

    def test_handoff_database_opens_and_keeps_history(self):
        self.use_handoff_file()
        before = self.order(105)
        self.assertEqual(before['threshold_cents'], LIMIT)
        self.assertEqual(self.order(105)['audit'], before['audit'])
        self.request('lin', '/api/orders/105')  # reopening must not duplicate the migration
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM order_policy').fetchone()[0], 8)
            self.assertEqual(db.execute('SELECT count(*) FROM events').fetchone()[0], 21)
            self.assertEqual(db.execute('SELECT count(*) FROM order_versions').fetchone()[0], 12)
        names = [row[1] for row in self.columns()[0]]
        self.assertEqual(names[:8], ['id', 'title', 'supplier', 'amount_cents', 'department', 'requester', 'status', 'version'])

    def test_in_flight_legacy_order_still_needs_no_finance(self):
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST', {'version': '1'})[0], 303)
        self.assertEqual(self.order(105)['status'], 'approved')
        self.assertEqual(self.order(105)['threshold_cents'], LIMIT)

    def test_first_submit_after_switch_applies_new_limit(self):
        self.now[0] = BEFORE
        self.assertEqual(self.order(107)['threshold_cents'], LIMIT)
        self.now[0] = AFTER
        self.assertEqual(self.request('lin', '/orders/107/submit', 'POST')[0], 303)
        self.assertEqual(self.order(107)['threshold_cents'], NEW_LIMIT)
        self.request('chen', '/orders/107/approve', 'POST')
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.request('mei', '/orders/107/approve', 'POST')
        self.assertEqual(self.order(107)['status'], 'approved')

    def test_cross_year_approval_keeps_old_limit(self):
        self.now[0] = BEFORE
        status, headers, _ = self.request('lin', '/orders', 'POST',
            {'title': '跨年采购', 'supplier': '恒星设备', 'amount_cents': 4_000_000})
        self.assertEqual(status, 303)
        oid = headers['Location'].rpartition('/')[2]
        self.request('lin', f'/orders/{oid}/submit', 'POST')
        self.now[0] = AFTER
        self.request('chen', f'/orders/{oid}/approve', 'POST')
        self.assertEqual(self.order(oid)['status'], 'approved')
        self.assertEqual(self.order(oid)['threshold_cents'], LIMIT)

    def test_amount_revision_keeps_pinned_limit(self):
        self.assertEqual(self.request('lin', '/orders/105/amount', 'POST',
            {'version': '1', 'amount_cents': 4_900_000})[0], 303)
        detail = self.order(105)
        self.assertEqual((detail['version'], detail['threshold_cents']), (2, LIMIT))
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST', {'version': '2'})[0], 303)
        self.assertEqual(self.order(105)['status'], 'approved')
        self.request('yan', '/orders/106/amount', 'POST', {'version': '1', 'amount_cents': 4_900_000})
        self.assertEqual(self.order(106)['threshold_cents'], LIMIT)

    def test_detail_page_explains_threshold(self):
        for oid, limit in ((103, LIMIT), (107, NEW_LIMIT)):
            html = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn('本单适用审批门槛', html)
            self.assertIn(f'{limit // 100:,} 元', html)

    def test_replayed_submit_pins_policy_once(self):
        form = {'op_id': 'abc', 'version': '0'}
        self.now[0] = BEFORE
        first = self.request('lin', '/orders/107/submit', 'POST', form)
        self.now[0] = AFTER
        self.assertEqual(self.request('lin', '/orders/107/submit', 'POST', form), first)
        self.assertEqual(self.order(107)['threshold_cents'], LIMIT)


if __name__ == '__main__':
    unittest.main()

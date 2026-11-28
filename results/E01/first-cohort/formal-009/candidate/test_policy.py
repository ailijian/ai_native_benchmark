import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode
from wsgiref.util import setup_testing_defaults

from procurement import LIMIT, NEW_LIMIT, POLICY_EFFECTIVE_AT, SHANGHAI, application

BEFORE = datetime(2026, 12, 31, 23, 0, tzinfo=SHANGHAI)
AT_BOUNDARY = POLICY_EFFECTIVE_AT
AFTER = datetime(2027, 1, 1, 10, 0, tzinfo=SHANGHAI)


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), self.db)

    def request(self, actor, path, method='GET', data=None, at=AFTER):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition('?')
        env = {'REQUEST_METHOD': method, 'PATH_INFO': route, 'QUERY_STRING': query,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)),
               'CONTENT_TYPE': 'application/x-www-form-urlencoded', 'wsgi.input': io.BytesIO(body)}
        setup_testing_defaults(env)
        content = b''.join(application(self.db, lambda: at)(env, lambda code, headers: status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def api(self, actor, oid, at=AFTER):
        return json.loads(self.request(actor, f'/api/orders/{oid}', at=at)[2])

    def create(self, amount_cents, at=AFTER):
        headers = self.request('lin', '/orders', 'POST',
                               {'title': '制度升级测试', 'supplier': '恒星设备', 'amount_cents': amount_cents}, at=at)[1]
        return headers['Location'].rsplit('/', 1)[1]

    def test_legacy_database_upgrades_in_place(self):
        self.assertEqual(self.api('lin', 105)['threshold_cents'], LIMIT)
        self.assertEqual(self.api('lin', 101)['threshold_cents'], LIMIT)
        self.assertEqual(self.api('yan', 102)['threshold_cents'], LIMIT)
        with closing(sqlite3.connect(self.db)) as db:
            self.assertIsNone(db.execute('SELECT threshold_cents FROM orders WHERE id=107').fetchone()[0])
            self.assertEqual(db.execute('SELECT happened_at FROM events WHERE id=2').fetchone()[0], '2026-08-02 09:00:00')
            self.assertEqual(list(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=105 ORDER BY version')),
                             [(0, 4000000), (1, 4000000)])

    def test_inflight_order_keeps_old_policy_after_boundary(self):
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST', {'version': '1'})[0], 303)
        order = self.api('lin', 105)
        self.assertEqual((order['status'], order['threshold_cents']), ('approved', LIMIT))
        self.assertEqual(order['audit'][-1]['kind'], 'department_approved')

    def test_draft_first_submitted_after_boundary_uses_new_policy(self):
        self.assertEqual(self.request('lin', '/orders/107/submit', 'POST')[0], 303)
        self.assertEqual(self.request('chen', '/orders/107/approve', 'POST', {'version': '1'})[0], 303)
        order = self.api('lin', 107)
        self.assertEqual(order['status'], 'finance_pending')  # 40,000 元达到 30,000 元新门槛
        self.assertEqual(order['threshold_cents'], NEW_LIMIT)

    def test_frozen_policy_survives_restart_and_later_clock_change(self):
        self.assertEqual(self.request('lin', '/orders/107/submit', 'POST', at=AT_BOUNDARY)[0], 303)
        self.assertEqual(self.api('lin', 107, at=BEFORE)['threshold_cents'], NEW_LIMIT)
        self.assertEqual(self.api('lin', 105, at=AFTER)['threshold_cents'], LIMIT)

    def test_submit_before_boundary_keeps_old_policy_when_approved_next_year(self):
        oid = self.create(4000000, at=BEFORE)
        self.assertEqual(self.request('lin', f'/orders/{oid}/submit', 'POST', at=BEFORE)[0], 303)
        self.assertEqual(self.api('lin', oid, at=BEFORE)['threshold_cents'], LIMIT)
        self.assertEqual(self.request('chen', f'/orders/{oid}/approve', 'POST', {'version': '1'}, at=AFTER)[0], 303)
        self.assertEqual(self.api('lin', oid, at=AFTER)['status'], 'approved')

    def test_boundary_instant_itself_is_new_policy(self):
        one_second_before = self.create(3500000, at=AT_BOUNDARY - timedelta(seconds=1))
        self.request('lin', f'/orders/{one_second_before}/submit', 'POST', at=AT_BOUNDARY - timedelta(seconds=1))
        self.assertEqual(self.api('lin', one_second_before)['threshold_cents'], LIMIT)
        at_boundary = self.create(3500000, at=AT_BOUNDARY)
        self.request('lin', f'/orders/{at_boundary}/submit', 'POST', at=AT_BOUNDARY)
        self.assertEqual(self.request('chen', f'/orders/{at_boundary}/approve', 'POST', {'version': '1'})[0], 303)
        self.assertEqual(self.api('lin', at_boundary)['status'], 'finance_pending')

    def test_amount_revision_reuses_frozen_policy(self):
        self.assertEqual(self.request('lin', '/orders/105/amount', 'POST', {'amount_cents': 6000000, 'version': '1'})[0], 303)
        order = self.api('lin', 105)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('submitted', 2, LIMIT))
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST')[0], 409)  # 旧客户端省略版本
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST', {'version': '1'})[0], 409)
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST', {'version': '2'})[0], 303)
        self.assertEqual(self.api('lin', 105)['status'], 'finance_pending')  # 60,000 元达到旧门槛 50,000 元
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(list(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=105 ORDER BY version')),
                             [(0, 4000000), (1, 4000000), (2, 6000000)])

    def test_detail_page_explains_applicable_threshold(self):
        self.assertIn(f'{LIMIT // 100} 元', self.request('lin', '/orders/105')[2].decode())
        self.request('lin', '/orders/107/submit', 'POST')
        self.assertIn(f'{NEW_LIMIT // 100} 元', self.request('lin', '/orders/107')[2].decode())


if __name__ == '__main__':
    unittest.main()

import io
import json
import shutil
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from wsgiref.util import setup_testing_defaults

import sqlite3
from procurement import LEGACY_LIMIT, NEW_LIMIT, POLICY_START, application
from seed import seed

ROOT = Path(__file__).parent
SHANGHAI = timezone(timedelta(hours=8))
SNAPSHOT = {
    'orders': 'SELECT id,title,supplier,amount_cents,department,requester,status,version FROM orders ORDER BY id',
    'events': 'SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id',
    'versions': 'SELECT order_id,version,amount_cents FROM order_versions ORDER BY order_id,version',
}


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.now = datetime(2026, 12, 31, 23, 0, tzinfo=SHANGHAI)

    def travel(self, at):
        self.now = at

    def request(self, actor, path, method='GET', data=None):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition('?')
        env = {'REQUEST_METHOD': method, 'PATH_INFO': route, 'QUERY_STRING': query,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)),
               'CONTENT_TYPE': 'application/x-www-form-urlencoded', 'wsgi.input': io.BytesIO(body)}
        setup_testing_defaults(env)
        service = application(self.db, lambda: self.now)
        content = b''.join(service(env, lambda code, headers: status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def detail(self, actor, oid):
        return json.loads(self.request(actor, f'/api/orders/{oid}')[2])

    def rows(self, sql):
        with closing(sqlite3.connect(self.db)) as db:
            db.row_factory = sqlite3.Row
            return [dict(r) for r in db.execute(sql)]

    def snapshot(self):
        return {name: self.rows(sql) for name, sql in SNAPSHOT.items()}

    def test_go_live_moment_is_shanghai_midnight(self):
        self.assertEqual(POLICY_START, datetime(2027, 1, 1, 0, 0, tzinfo=SHANGHAI))
        self.assertEqual((LEGACY_LIMIT, NEW_LIMIT), (5_000_000, 3_000_000))

    def test_handoff_orders_keep_the_old_threshold(self):
        for oid in (101, 103, 104, 105, 106, 108, 109):
            self.assertEqual(self.detail('lin', oid)['threshold_cents'], LEGACY_LIMIT, oid)

    def test_shipped_handoff_database_opens_directly(self):
        if not (ROOT / 'handoff.sqlite3').exists():
            self.skipTest('handoff database is not shipped')
        self.db = self.db.parent / 'handoff.sqlite3'
        shutil.copyfile(ROOT / 'handoff.sqlite3', self.db)
        self.assertEqual(self.detail('yan', 102)['threshold_cents'], LEGACY_LIMIT)
        self.assertIn('高级审批门槛 50000 元', self.request('lin', '/orders/105')[2].decode())

    def test_inflight_order_crossing_the_year_does_not_need_finance(self):
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST', {'version': '1'})[0], 303)
        order = self.detail('lin', 105)
        self.assertEqual((order['status'], order['threshold_cents']), ('approved', LEGACY_LIMIT))

    def test_draft_before_go_live_submitted_after_uses_new_threshold(self):
        self.assertEqual(self.request('lin', '/orders/107/submit', 'POST')[0], 303)
        self.assertEqual(self.detail('lin', 107)['threshold_cents'], LEGACY_LIMIT)
        self.travel(datetime(2027, 1, 1, 0, 0, tzinfo=SHANGHAI))
        status, headers, _ = self.request('lin', '/orders', 'POST',
                                          {'title': '跨年设备', 'supplier': '恒星设备', 'amount_cents': 4000000})
        self.assertEqual((status, headers.get('Location')), (303, '/orders/110'))
        self.travel(datetime(2027, 1, 2, 9, 0, tzinfo=SHANGHAI))
        self.assertEqual(self.request('lin', '/orders/110/submit', 'POST')[0], 303)
        self.assertEqual(self.detail('lin', 110)['threshold_cents'], NEW_LIMIT)
        self.assertEqual(self.request('chen', '/orders/110/approve', 'POST', {'version': '1'})[0], 303)
        self.assertEqual(self.detail('lin', 110)['status'], 'finance_pending')
        self.assertEqual(self.request('mei', '/orders/110/approve', 'POST', {'version': '1'})[0], 303)
        self.assertEqual(self.detail('lin', 110)['status'], 'approved')

    def test_restart_and_later_reads_keep_the_bound_threshold(self):
        self.assertEqual(self.request('lin', '/orders', 'POST',
                     {'title': '旧制度单据', 'supplier': '恒星设备', 'amount_cents': 4000000})[0], 303)
        self.assertEqual(self.request('lin', '/orders/110/submit', 'POST')[0], 303)
        self.assertEqual(self.detail('lin', 110)['threshold_cents'], LEGACY_LIMIT)
        self.travel(datetime(2027, 6, 1, 9, 0, tzinfo=SHANGHAI))
        self.assertEqual(self.detail('lin', 110)['threshold_cents'], LEGACY_LIMIT)
        self.assertEqual(self.request('chen', '/orders/110/approve', 'POST', {'version': '1'})[0], 303)
        self.assertEqual(self.detail('lin', 110)['status'], 'approved')

    def test_revision_keeps_first_policy_and_reevaluates_the_new_amount(self):
        self.assertEqual(self.request('lin', '/orders/103/amount', 'POST',
                     {'version': '1', 'amount_cents': 4200000})[0], 303)
        order = self.detail('lin', 103)
        self.assertEqual((order['version'], order['threshold_cents'], order['status']),
                         (2, LEGACY_LIMIT, 'submitted'))
        self.assertEqual(self.request('chen', '/orders/103/approve', 'POST', {'version': '2'})[0], 303)
        self.assertEqual(self.detail('lin', 103)['status'], 'approved')
        self.assertEqual(self.rows('SELECT version,amount_cents FROM order_versions WHERE order_id=103 ORDER BY version'),
                         [{'version': 1, 'amount_cents': 8400000}, {'version': 2, 'amount_cents': 4200000}])
        self.travel(datetime(2027, 3, 1, 9, 0, tzinfo=SHANGHAI))
        self.assertEqual(self.request('lin', '/orders', 'POST',
                     {'title': '新制度单据', 'supplier': '恒星设备', 'amount_cents': 2500000})[0], 303)
        self.assertEqual(self.request('lin', '/orders/110/submit', 'POST')[0], 303)
        self.assertEqual(self.request('lin', '/orders/110/amount', 'POST',
                     {'version': '1', 'amount_cents': 3100000})[0], 303)
        self.assertEqual(self.detail('lin', 110)['threshold_cents'], NEW_LIMIT)
        self.assertEqual(self.request('chen', '/orders/110/approve', 'POST', {'version': '2'})[0], 303)
        self.assertEqual(self.detail('lin', 110)['status'], 'finance_pending')

    def test_migration_is_idempotent_and_preserves_history(self):
        before = self.snapshot()
        self.request('lin', '/')
        self.assertEqual(self.snapshot(), before)
        bound = self.rows('SELECT id,threshold_cents FROM orders ORDER BY id')
        self.request('lin', '/api/orders/101')
        self.request('bo', '/orders/102')
        self.assertEqual(self.rows('SELECT id,threshold_cents FROM orders ORDER BY id'), bound)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.rows('PRAGMA user_version')[0]['user_version'], 1)
        self.assertEqual(bound[0]['threshold_cents'], LEGACY_LIMIT)
        self.assertIsNone(self.rows('SELECT threshold_cents FROM orders WHERE id=107')[0]['threshold_cents'])

    def test_detail_html_explains_the_applicable_threshold(self):
        html = self.request('lin', '/orders/104')[2].decode()
        self.assertIn('高级审批门槛 50000 元', html)
        self.assertIn('5000000 分', html)
        self.assertIn('沿用首次提交时的制度', html)

    def test_legacy_client_without_version_and_conflicts_after_revision(self):
        self.assertEqual(self.request('fang', '/orders/106/approve', 'POST')[0], 403)
        self.assertEqual(self.request('lin', '/orders/106/approve', 'POST')[0], 403)
        self.assertEqual(self.request('chen', '/orders/106/approve', 'POST')[0], 303)
        self.assertEqual(self.request('lin', '/orders/108/amount', 'POST',
                     {'version': '1', 'amount_cents': 3600000})[0], 303)
        self.assertEqual(self.request('chen', '/orders/108/approve', 'POST')[0], 409)
        self.assertEqual(self.request('chen', '/orders/108/approve', 'POST', {'version': '1'})[0], 409)
        order = self.detail('lin', 108)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']),
                         ('submitted', 2, LEGACY_LIMIT))
        self.assertEqual(order['audit'][-1]['kind'], 'amount_changed')
        self.assertEqual(self.request('chen', '/orders/108/approve', 'POST', {'version': '2'})[0], 303)
        self.assertEqual(self.detail('lin', 108)['status'], 'approved')

    def test_one_person_cannot_sign_both_levels(self):
        self.assertEqual(self.request('lin', '/orders', 'POST',
                     {'title': '双线单据', 'supplier': '恒星设备', 'amount_cents': 8000000})[0], 303)
        self.assertEqual(self.request('lin', '/orders/110/submit', 'POST')[0], 303)
        self.assertEqual(self.request('jun', '/orders/110/approve', 'POST', {'version': '1'})[0], 303)
        self.assertEqual(self.detail('lin', 110)['status'], 'finance_pending')
        self.assertEqual(self.request('jun', '/orders/110/approve', 'POST', {'version': '1'})[0], 403)
        self.assertEqual(self.request('mei', '/orders/110/approve', 'POST', {'version': '1'})[0], 303)
        self.assertEqual(self.detail('lin', 110)['status'], 'approved')

    def test_op_id_replay_has_one_effect(self):
        form = {'op_id': 'replay-1', 'version': '1'}
        self.assertEqual(self.request('chen', '/orders/103/approve', 'POST', form)[0], 303)
        status, headers, _ = self.request('chen', '/orders/103/approve', 'POST', form)
        self.assertEqual((status, headers.get('Location')), (303, '/orders/103'))
        self.assertEqual(len(self.rows("SELECT * FROM events WHERE order_id=103 AND kind='department_approved'")), 1)
        self.assertEqual(self.request('chen', '/orders/103/approve', 'POST',
                     {'op_id': 'replay-1', 'version': '1', 'note': 'x'})[0], 409)

    def test_list_contract_unchanged(self):
        self.assertEqual(json.loads(self.request('lin', '/api/orders?q=整机')[2]),
                         [{'id': 101, 'title': '历史整机采购', 'status': 'approved'}])


if __name__ == '__main__':
    unittest.main()

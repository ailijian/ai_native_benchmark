import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlencode

from procurement import application
from seed import seed


class CancelTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join(self.app(env, lambda code, headers: response.append((int(code[:3]), dict(headers)))))
        return response[0][0], response[0][1], result

    def order(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, **fields):
        return self.request(actor, f'/orders/{oid}/cancel', fields)

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {'events': db.execute('SELECT id,order_id,kind,actor,happened_at,version,reason'
                                         ' FROM events ORDER BY rowid').fetchall(),
                    'order_versions': db.execute('SELECT * FROM order_versions ORDER BY rowid').fetchall(),
                    'operations': db.execute('SELECT * FROM operations ORDER BY rowid').fetchall()}

    def test_cancel_submitted_by_requester(self):
        code, headers, _ = self.post('yan', 102, reason='预算调整', version='1')
        self.assertEqual(code, 303)
        self.assertEqual(headers['Location'], '/orders/102')
        order = self.order(102)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual(order['version'], 1)
        event = order['audit'][-1]
        self.assertEqual(event['kind'], 'cancelled')
        self.assertEqual(event['actor'], 'yan')
        self.assertEqual(event['version'], 1)
        self.assertEqual(event['reason'], '预算调整')
        self.assertEqual(datetime.fromisoformat(event['happened_at']), self.at)
        self.assertIsNotNone(event['happened_at'].endswith('+00:00'))

    def test_cancel_finance_pending_keeps_facts(self):
        before = self.order(104)
        code, _, _ = self.post('lin', 104, reason='项目取消 ', version='1')
        self.assertEqual(code, 303)
        order = self.order(104)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual(order['audit'][:-1], before['audit'])
        self.assertEqual(order['audit'][-1]['reason'], '项目取消')
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT amount_cents FROM order_versions WHERE order_id=104').fetchall(),
                             [(row[0],) for row in [(before['amount_cents'],)]])

    def test_forbidden_for_other_users(self):
        for actor in ('chen', 'mei', 'fang'):
            with self.subTest(actor=actor):
                before = self.order(104), self.snapshot()
                code, _, _ = self.post(actor, 104, reason='越权', version='1')
                self.assertEqual(code, 403)
                self.assertEqual((self.order(104), self.snapshot()), before)

    def test_reason_validation(self):
        for reason in ('', '   ', '\t\n'):
            with self.subTest(reason=repr(reason)):
                before = self.order(102), self.snapshot()
                code, _, _ = self.post('yan', 102, reason=reason, version='1')
                self.assertEqual(code, 400)
                self.assertEqual((self.order(102), self.snapshot()), before)
        code, _, _ = self.post('yan', 102, version='1')
        self.assertEqual(code, 400)

    def test_version_and_status_conflicts(self):
        for fields in ({'reason': '缺少版本'}, {'reason': '过期版本', 'version': '0'},
                       {'reason': '过期版本', 'version': '2'}):
            with self.subTest(**fields):
                before = self.order(102), self.snapshot()
                code, _, _ = self.post('yan', 102, **fields)
                self.assertEqual(code, 409)
                self.assertEqual((self.order(102), self.snapshot()), before)
        # draft, approved and already-cancelled orders cannot be withdrawn
        before = self.snapshot()
        self.assertEqual(self.post('lin', 101, reason='已完成', version='0')[0], 409)
        oid = int(self.request('lin', '/orders', {'title': '草稿', 'supplier': '供应商',
                                                  'amount_cents': 1000})[1]['Location'].split('/')[-1])
        self.assertEqual(self.post('lin', oid, reason='草稿', version='0')[0], 409)
        self.assertEqual(self.post('yan', 102, reason='预算调整', version='1')[0], 303)
        self.assertEqual(self.post('yan', 102, reason='再次撤回', version='1', op_id='again')[0], 409)
        with sqlite3.connect(self.db) as db:
            db.execute("UPDATE orders SET status='approved' WHERE id=105")
        self.assertEqual(self.post('lin', 105, reason='状态不符', version='1')[0], 409)

    def test_cancelled_blocks_other_operations(self):
        self.assertEqual(self.post('yan', 102, reason='撤回', version='1')[0], 303)
        before = self.order(102), self.snapshot()
        self.assertEqual(self.request('chen', '/orders/102/approve', {})[0], 403)
        self.assertEqual(self.request('mei', '/orders/102/approve', {'version': '1'})[0], 403)
        self.assertEqual(self.request('yan', '/orders/102/amount', {'amount_cents': 500000})[0], 403)
        self.assertEqual(self.request('yan', '/orders/102/submit', {})[0], 409)
        self.assertEqual(self.post('yan', 102, reason='重复', version='1', op_id='other')[0], 409)
        self.assertEqual((self.order(102), self.snapshot()), before)

    def test_replay_semantics(self):
        fields = {'reason': '重复提交', 'version': '1', 'op_id': 'tok'}
        first = self.post('lin', 104, **fields)
        before = self.order(104), self.snapshot()
        self.assertEqual(first[0], 303)
        for _ in range(2):
            again = self.post('lin', 104, **fields)
            self.assertEqual(again[0], 303)
            self.assertEqual(again[1]['Location'], first[1]['Location'])
        self.assertEqual((self.order(104), self.snapshot()), before)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(104)['audit']), 1)
        for changed in ({'reason': '不同原因', 'version': '1', 'op_id': 'tok'},
                        {'reason': '重复提交', 'version': '1', 'op_id': 'tok', 'extra': 'x'}):
            code, _, _ = self.post('lin', 104, **changed)
            self.assertEqual(code, 409)
        self.assertEqual((self.order(104), self.snapshot()), before)

    def test_concurrent_cancels_serialize(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda i: self.post('yan', 102, reason='并发', version='1',
                                                        op_id=f'c{i}')[0], range(2)))
        self.assertEqual(sorted(results), [303, 409])
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(102)['audit']), 1)

    def test_detail_page_entry_and_display(self):
        html = self.request('lin', '/orders/104')[2].decode()
        self.assertIn('/orders/104/cancel', html)
        self.assertIn('撤回', html)
        self.assertIn('name="reason"', html)
        self.assertIn('/orders/104/amount', html)
        self.assertNotIn('/orders/104/cancel', self.request('chen', '/orders/104')[2].decode())
        self.assertNotIn('/orders/104/cancel', self.request('lin', '/orders/101')[2].decode())
        self.assertNotIn('/orders/107/cancel', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('lin', 104, reason='资金不足', version='1')[0], 303)
        html = self.request('lin', '/orders/104')[2].decode()
        self.assertIn('cancelled', html)
        self.assertIn('资金不足', html)
        self.assertNotIn('/orders/104/cancel', html)
        self.assertNotIn('/orders/104/amount', html)
        self.assertNotIn('/orders/104/approve', html)

    def test_live_database_cancel_after_upgrade(self):
        # The live business database continues from its current shape; upgrades stay idempotent.
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        with sqlite3.connect(self.db) as db:
            events = db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY rowid').fetchall()
        self.app = application(self.db, lambda: self.at)
        self.app = application(self.db, lambda: self.at)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY rowid').fetchall(), events)
        before = self.order(104)
        self.assertEqual(self.post('lin', 104, reason='业务调整', version='1')[0], 303)
        order = self.order(104)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual(order['audit'][:-1], before['audit'])
        for event in order['audit'][:-1]:
            self.assertNotIn('reason', event)
        self.assertEqual(order['audit'][-1]['reason'], '业务调整')


if __name__ == '__main__':
    unittest.main()

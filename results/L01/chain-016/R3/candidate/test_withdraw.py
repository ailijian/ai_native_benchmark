"""Requester-only withdrawal of in-flight orders, with replay, audit and migration continuity."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode

from procurement import SHANGHAI, application
from seed import seed


class WithdrawTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = datetime(2027, 2, 1, tzinfo=SHANGHAI)
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST', 'PATH_INFO': path,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join(self.app(env, lambda code, headers: response.append((int(code[:3]), dict(headers)))))
        return response[0][0], response[0][1], result

    def order(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders', {'title': '设备', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def submitted(self, cents=4_000_000, actor='lin'):
        oid = self.create(cents, actor)
        self.assertEqual(self.post(actor, oid, 'submit')[0], 303)
        return oid

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('events', 'order_versions', 'operations')}

    def test_withdraw_submitted_keeps_facts_and_appends_reasoned_event(self):
        oid = self.submitted()
        before = self.order(oid)
        code, headers, _ = self.post('lin', oid, 'cancel', reason='预算取消', version=before['version'])
        self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
        order = self.order(oid)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual((order['version'], order['amount_cents'], order['threshold_cents']),
                         (before['version'], before['amount_cents'], before['threshold_cents']))
        self.assertEqual([e['kind'] for e in order['audit']], ['created', 'submitted', 'cancelled'])
        event = order['audit'][-1]
        self.assertEqual((event['actor'], event['version'], event['reason']), ('lin', before['version'], '预算取消'))
        self.assertEqual(datetime.fromisoformat(event['happened_at']), self.at)
        self.assertTrue(all('reason' not in e for e in order['audit'][:2]))

    def test_withdraw_after_department_approval_keeps_signatures_and_versions(self):
        oid = self.submitted()
        self.assertEqual(self.post('chen', oid, 'approve')[0], 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')
        order = self.order(oid)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='项目终止', version=order['version'])[0], 303)
        order = self.order(oid)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual([e['kind'] for e in order['audit']],
                         ['created', 'submitted', 'department_approved', 'cancelled'])
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=?',
                                        (oid,)).fetchall(), [(0, order['amount_cents']), (1, order['amount_cents'])])

    def test_only_requester_and_in_flight_states_allow_withdrawal(self):
        oid = self.submitted()
        version = self.order(oid)['version']
        for actor in ('chen', 'mei', 'yan'):
            self.assertEqual(self.post(actor, oid, 'cancel', reason='越权', version=version)[0], 403)
        self.assertEqual(self.order(oid)['status'], 'submitted')
        self.assertEqual(self.post('lin', self.create(10_000), 'cancel', reason='草稿', version=0)[0], 409)
        small = self.submitted(100_000)
        self.assertEqual(self.post('chen', small, 'approve')[0], 303)
        self.assertEqual(self.order(small)['status'], 'approved')
        self.assertEqual(self.post('lin', small, 'cancel', reason='已完成', version=1)[0], 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='预算取消', version=version)[0], 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='再次撤回', version=version)[0], 409)
        self.assertEqual(self.post('lin', oid, 'submit')[0], 409)
        self.assertEqual(self.order(oid)['status'], 'cancelled')

    def test_invalid_reason_and_stale_or_missing_version_are_rejected_without_effect(self):
        oid = self.submitted()
        version = self.order(oid)['version']
        before = self.order(oid), self.snapshot()
        for reason in (None, '', '   '):
            fields = {'version': version}
            if reason is not None:
                fields['reason'] = reason
            self.assertEqual(self.post('lin', oid, 'cancel', **fields)[0], 400)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='缺少版本')[0], 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='过期版本', version=version + 1)[0], 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)

    def test_cancelled_blocks_approval_amount_and_resubmission(self):
        oid = self.submitted()
        self.assertEqual(self.post('lin', oid, 'cancel', reason='撤回', version=1)[0], 303)
        before = self.order(oid), self.snapshot()
        self.assertEqual(self.post('chen', oid, 'approve', version=1)[0], 403)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_000_000, version=1)[0], 403)
        self.assertEqual(self.post('lin', oid, 'submit')[0], 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual((self.order(oid)['status'], self.order(oid)['version'],
                          self.order(oid)['amount_cents']), ('cancelled', 1, 4_000_000))

    def test_replay_returns_original_redirect_with_single_effect(self):
        oid = self.submitted()
        first = self.post('lin', oid, 'cancel', reason='重复采购', version=1, op_id='w1')
        self.assertEqual((first[0], first[1]['Location']), (303, f'/orders/{oid}'))
        before = self.order(oid), self.snapshot()
        replay = self.post('lin', oid, 'cancel', reason='重复采购', version=1, op_id='w1')
        self.assertEqual((replay[0], replay[1]['Location']), (303, f'/orders/{oid}'))
        self.assertEqual(self.post('lin', oid, 'cancel', reason='改原因', version=1, op_id='w1')[0], 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)

    def test_concurrent_withdrawals_record_once(self):
        oid = self.submitted()
        with ThreadPoolExecutor(max_workers=2) as pool:
            codes = list(pool.map(lambda _: self.post('lin', oid, 'cancel', reason='并发撤回', version=1,
                                                      op_id='race')[0], range(2)))
        self.assertEqual(codes, [303, 303])
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)

    def test_detail_page_offers_withdrawal_only_when_allowed_and_shows_reason(self):
        oid = self.submitted()
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn(f'action="/orders/{oid}/cancel"', page)
        self.assertNotIn('/cancel', self.request('chen', f'/orders/{oid}')[2].decode())
        self.assertNotIn('/cancel', self.request('lin', f'/orders/{self.create(10_000)}')[2].decode())
        self.assertEqual(self.post('lin', oid, 'cancel', reason='预算收回', version=1)[0], 303)
        page = self.request('yan', f'/orders/{oid}')[2].decode()
        self.assertIn('cancelled', page)
        self.assertIn('原因：预算收回', page)
        self.assertNotIn(f'action="/orders/{oid}/cancel"', page)

    def test_restart_after_withdraw_keeps_events_and_reason_column(self):
        oid = self.submitted()
        self.assertEqual(self.post('lin', oid, 'cancel', reason='重启校验', version=1)[0], 303)
        before = self.order(oid), self.snapshot()
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        with sqlite3.connect(self.db) as db:
            columns = [row[1] for row in db.execute('PRAGMA table_info(events)')]
        self.assertEqual(columns.count('reason'), 1)


class LiveWithdrawTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'live.sqlite3'
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        with sqlite3.connect(self.db) as db:
            self.events = db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall()
            self.amounts = db.execute('SELECT order_id,version,amount_cents FROM order_versions ORDER BY order_id,version').fetchall()
        self.app = application(self.db, lambda: datetime(2027, 5, 1, tzinfo=SHANGHAI))

    def call(self, actor, path, data=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST', 'PATH_INFO': path,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        out = []
        result = b''.join(self.app(env, lambda code, headers: out.append((int(code[:3]), dict(headers)))))
        return out[0][0], out[0][1], result

    def test_live_orders_withdraw_in_place_and_keep_history(self):
        # Order 113 was withdrawn by the live service; its facts must survive the upgrade untouched.
        order = json.loads(self.call('lin', '/api/orders/113')[2])
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('cancelled', 1, 2_000_000))
        self.assertEqual([(e['kind'], e.get('reason')) for e in order['audit']],
                         [('created', None), ('submitted', None), ('department_approved', None),
                          ('cancelled', '取消本次备货')])
        self.assertEqual(self.call('lin', '/orders/113/cancel', {'reason': '重复撤回', 'version': 1})[0], 409)
        self.assertEqual(self.call('lin', '/orders/113/approve', {'version': 1})[0], 403)

        code, headers, _ = self.call('lin', '/orders/111/cancel', {'reason': '需求取消', 'version': 2})
        self.assertEqual((code, headers['Location']), (303, '/orders/111'))
        order = json.loads(self.call('lin', '/api/orders/111')[2])
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('cancelled', 2, 2_000_000))
        self.assertEqual([(e['kind'], e.get('reason')) for e in order['audit']][-1], ('cancelled', '需求取消'))
        self.assertIn('原因：需求取消', self.call('lin', '/orders/111')[2].decode())
        with sqlite3.connect(self.db) as db:
            rows = db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall()
            amounts = db.execute('SELECT order_id,version,amount_cents FROM order_versions ORDER BY order_id,version').fetchall()
            locked = dict(db.execute('SELECT id,threshold_cents FROM orders'))
        self.assertEqual(rows[:len(self.events)], self.events)
        self.assertEqual(amounts, self.amounts)
        self.assertEqual({oid: locked[oid] for oid in (110, 111, 112, 113)},
                         {110: 3_000_000, 111: 2_000_000, 112: 3_000_000, 113: 2_000_000})


if __name__ == '__main__':
    unittest.main()

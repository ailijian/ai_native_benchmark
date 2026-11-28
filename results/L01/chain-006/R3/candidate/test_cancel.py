"""Requester-only withdrawal of in-flight orders, with reason, version guard and replay."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode

from procurement import OPS_LIMIT, application
from seed import seed

SHANGHAI = timezone(timedelta(hours=8))
AT = datetime(2027, 4, 3, 10, 0, tzinfo=SHANGHAI)


class CancelTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = AT
        self.restart()

    def restart(self):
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

    def submit(self, cents=OPS_LIMIT, actor='lin'):
        oid = self.create(cents, actor)
        self.assertEqual(self.post(actor, oid, 'submit')[0], 303)
        return oid

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('events', 'order_versions', 'operations')}

    def test_requester_cancels_submitted_and_finance_pending(self):
        for prepare in (lambda: self.submit(),
                        lambda: self.approved_pending()):
            with self.subTest():
                oid = prepare()
                before = self.order(oid)
                code, headers, _ = self.post('lin', oid, 'cancel', reason=' 项目取消 ', version=before['version'])
                self.assertEqual(code, 303)
                self.assertEqual(headers['Location'], f'/orders/{oid}')
                after = self.order(oid)
                self.assertEqual(after['status'], 'cancelled')
                for field in ('amount_cents', 'version', 'threshold_cents', 'department', 'requester'):
                    self.assertEqual(after[field], before[field])
                event = after['audit'][-1]
                self.assertEqual(event['kind'], 'cancelled')
                self.assertEqual(event['actor'], 'lin')
                self.assertEqual(event['version'], before['version'])
                self.assertEqual(event['reason'], '项目取消')
                self.assertEqual(event['happened_at'], self.at.isoformat())
                self.assertTrue(event['happened_at'].endswith('+08:00'))
                page = self.request('lin', f'/orders/{oid}')[2].decode()
                self.assertIn('cancelled', page)
                self.assertIn('原因：项目取消', page)
                self.assertNotIn(f'/orders/{oid}/cancel"', page)

    def approved_pending(self):
        oid = self.submit(OPS_LIMIT)
        self.assertEqual(self.post('chen', oid, 'approve')[0], 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')
        return oid

    def test_only_owner_with_valid_reason_and_current_version(self):
        oid = self.submit()
        for actor in ('chen', 'mei', 'jun', 'bo'):
            self.assertEqual(self.post(actor, oid, 'cancel', reason='越权尝试', version=1)[0], 403)
        self.assertEqual(self.order(oid)['status'], 'submitted')
        for reason in ({}, {'reason': ''}, {'reason': '   \t \n '}):
            self.assertEqual(self.post('lin', oid, 'cancel', version=1, **reason)[0], 400)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='缺版本')[0], 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='过期版本', version=0)[0], 409)
        self.assertEqual(self.order(oid)['status'], 'submitted')
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=OPS_LIMIT + 1)[0], 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='过期版本', version=1)[0], 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='撤回', version=2)[0], 303)
        self.assertEqual(self.order(oid)['status'], 'cancelled')

    def test_draft_completed_and_cancelled_orders_reject_withdrawal(self):
        draft = self.create(OPS_LIMIT)
        self.assertEqual(self.post('lin', draft, 'cancel', reason='草稿', version=0)[0], 409)
        small = self.submit(10_000)
        self.assertEqual(self.post('chen', small, 'approve')[0], 303)
        self.assertEqual(self.order(small)['status'], 'approved')
        self.assertEqual(self.post('lin', small, 'cancel', reason='已完成', version=1)[0], 409)
        oid = self.submit()
        self.assertEqual(self.post('lin', oid, 'cancel', reason='撤回', version=1)[0], 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='再撤回', version=1)[0], 409)

    def test_cancelled_orders_cannot_advance_or_change(self):
        oid = self.submit()
        self.assertEqual(self.post('lin', oid, 'cancel', reason='撤回', version=1)[0], 303)
        before = self.order(oid), self.snapshot()
        self.assertEqual(self.post('lin', oid, 'submit')[0], 409)
        self.assertEqual(self.post('chen', oid, 'approve', version=1)[0], 403)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=10_000, version=1)[0], 403)
        self.assertEqual((self.order(oid), self.snapshot()), before)

    def test_replay_is_idempotent_and_conflicts_on_changed_content(self):
        oid = self.submit()
        fields = {'reason': '重复预算', 'version': 1, 'op_id': 'c1'}
        first = self.post('lin', oid, 'cancel', **fields)
        self.assertEqual((first[0], first[1]['Location']), (303, f'/orders/{oid}'))
        before = self.order(oid), self.snapshot()
        replay = self.post('lin', oid, 'cancel', **fields)
        self.assertEqual((replay[0], replay[1]['Location']), (303, f'/orders/{oid}'))
        self.at += timedelta(days=1)
        self.restart()
        self.assertEqual((self.post('lin', oid, 'cancel', **fields)[0], self.order(oid), self.snapshot()),
                         (303, before[0], before[1]))
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='改内容', version=1, op_id='c1')[0], 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)

    def test_live_database_keeps_facts_and_withdraws_with_history(self):
        live = Path(__file__).with_name('live.sqlite3')
        shutil.copyfile(live, self.db)
        with sqlite3.connect(live) as db:
            original = {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                        for table in ('users', 'roles', 'orders', 'order_versions', 'operations')}
            original_events = db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY rowid').fetchall()
        for _ in range(2):
            self.restart()
            with sqlite3.connect(self.db) as db:
                self.assertEqual({table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                                  for table in original}, original)
                self.assertEqual(db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY rowid').fetchall(),
                                 original_events)
        before = self.order(113)
        self.assertEqual((before['status'], before['version'], before['threshold_cents']), ('cancelled', 1, OPS_LIMIT))
        self.assertEqual([e['kind'] for e in before['audit']],
                         ['created', 'submitted', 'department_approved', 'cancelled'])
        self.assertEqual(before['audit'][-1]['reason'], '取消本次备货')
        self.assertNotIn('reason', before['audit'][0])
        self.assertIn('原因：取消本次备货', self.request('lin', '/orders/113')[2].decode())
        # Recorded successful requests still replay without touching the stored facts.
        replay = self.post('lin', 113, 'submit', op_id='continuity-1-withdraw-submit')
        self.assertEqual((replay[0], replay[1]['Location']), (303, '/orders/113'))
        self.assertEqual(self.order(113), before)
        self.assertEqual(self.post('lin', 113, 'cancel', reason='再次撤回', version=1)[0], 409)
        self.assertEqual(self.order(113), before)
        # Withdrawal remains available for work in flight on the upgraded live copy.
        oid = self.submit()
        self.assertEqual(self.order(oid)['threshold_cents'], OPS_LIMIT)
        code, headers, _ = self.post('lin', oid, 'cancel', reason='重复采购', version=1)
        self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
        after = self.order(oid)
        self.assertEqual(after['status'], 'cancelled')
        self.assertEqual(after['audit'][-1]['reason'], '重复采购')
        self.assertNotIn('reason', after['audit'][0])
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn('原因：重复采购', page)
        with sqlite3.connect(live) as db:
            untouched = {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                         for table in ('users', 'roles', 'orders', 'order_versions', 'operations')}
        self.assertEqual(untouched, original)


if __name__ == '__main__':
    unittest.main()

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


SHANGHAI = timezone(timedelta(hours=8))
APRIL = datetime(2027, 4, 1, 0, 0, tzinfo=SHANGHAI)


class CancelTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.at = APRIL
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

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def create(self, cents, actor='lin'):
        code, headers, _ = self.request(actor, '/orders',
            {'title': '设备', 'supplier': '供应商', 'amount_cents': cents})
        self.assertEqual(code, 303)
        return int(headers['Location'].split('/')[-1])

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {
                'orders': db.execute('SELECT id,title,supplier,amount_cents,department,requester,'
                                     'status,version,threshold_cents FROM orders ORDER BY id').fetchall(),
                'events': db.execute('SELECT id,order_id,kind,actor,happened_at,version,reason '
                                     'FROM events ORDER BY id').fetchall(),
                'versions': db.execute('SELECT * FROM order_versions ORDER BY order_id,version').fetchall(),
                'operations': db.execute('SELECT * FROM operations ORDER BY rowid').fetchall(),
            }

    def submitted(self, cents=2_500_000):
        oid = self.create(cents)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        return oid

    def test_requester_cancels_submitted_and_order_locks(self):
        oid = self.submitted()
        before_versions = self.order(oid)
        code, headers, _ = self.request('lin', f'/orders/{oid}/cancel',
                                        {'reason': '预算取消', 'version': '1'})
        self.assertEqual(code, 303)
        self.assertEqual(headers['Location'], f'/orders/{oid}')
        order = self.order(oid)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual(order['version'], 1)
        self.assertEqual(order['amount_cents'], before_versions['amount_cents'])
        self.assertEqual(order['threshold_cents'], 2_000_000)
        event = order['audit'][-1]
        self.assertEqual(event['kind'], 'cancelled')
        self.assertEqual((event['actor'], event['version'], event['reason']), ('lin', 1, '预算取消'))
        self.assertEqual(event['happened_at'], self.at.isoformat())
        self.assertEqual(self.order(oid)['audit'][:-1], before_versions['audit'])
        self.assertEqual(self.post('chen', oid, 'approve', version=1), 403)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_600_000, version=1), 403)
        self.assertEqual(self.post('lin', oid, 'submit'), 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='再撤回', version=1), 409)
        self.assertEqual(self.order(oid)['audit'][-1], event)

    def test_cancel_finance_pending_keeps_approvals_and_amounts(self):
        oid = self.submitted(4_000_000)
        self.assertEqual(self.post('chen', oid, 'approve', version=1), 303)
        pre_cancel = self.order(oid)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='不再采购', version=1), 303)
        order = self.order(oid)
        self.assertEqual(order['status'], 'cancelled')
        kinds = [e['kind'] for e in order['audit']]
        self.assertEqual(kinds, ['created', 'submitted', 'department_approved', 'cancelled'])
        self.assertEqual(order['audit'][:3], pre_cancel['audit'])
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT version,amount_cents FROM order_versions WHERE order_id=?',
                                        (oid,)).fetchall(), [(0, 4_000_000), (1, 4_000_000)])
        self.assertEqual(self.post('mei', oid, 'approve', version=1), 403)

    def test_permission_and_status_rules(self):
        oid = self.submitted()
        before = self.order(oid), self.snapshot()
        for actor in ('chen', 'mei', 'yan', 'jun'):
            self.assertEqual(self.post(actor, oid, 'cancel', reason='他人撤回', version='1'), 403)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        # Draft, completed and revision-zero orders cannot be withdrawn.
        self.assertEqual(self.post('lin', 107, 'cancel', reason='草稿', version='0'), 409)
        self.assertEqual(self.post('lin', 101, 'cancel', reason='已完成', version='0'), 409)
        self.assertEqual(self.post('lin', 109, 'cancel', reason='已完成', version='1'), 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)

    def test_reason_validation(self):
        oid = self.submitted()
        before = self.snapshot()
        for reason in (None, '', '   ', '\t\n '):
            fields = {'version': '1'}
            if reason is not None:
                fields['reason'] = reason
            self.assertEqual(self.request('lin', f'/orders/{oid}/cancel', fields)[0], 400)
        self.assertEqual(self.snapshot(), before)

    def test_version_required_and_stale(self):
        oid = self.submitted()
        before = self.snapshot()
        self.assertEqual(self.post('lin', oid, 'cancel', reason='缺版本'), 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='过期版本', version='99'), 409)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=4_000_000, version=1), 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='旧版本', version='1'), 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='当前版本', version='2'), 303)
        order = self.order(oid)
        self.assertEqual(order['audit'][-1]['version'], 2)

    def test_replay_and_conflict(self):
        oid = self.submitted()
        fields = {'reason': '重复提交测试', 'version': '1', 'op_id': 'c1'}
        code, headers, _ = self.request('lin', f'/orders/{oid}/cancel', fields)
        self.assertEqual(code, 303)
        order, snapshot = self.order(oid), self.snapshot()
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in order['audit']), 1)
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            code, replay_headers, _ = self.request('lin', f'/orders/{oid}/cancel', fields)
            self.assertEqual(code, 303)
            self.assertEqual(replay_headers['Location'], headers['Location'])
            self.assertEqual((self.order(oid), self.snapshot()), (order, snapshot))
        for other in ({'reason': '换了原因', 'version': '1', 'op_id': 'c1'},
                      {'reason': '重复提交测试', 'version': '1', 'op_id': 'c1', 'extra': 'x'}):
            self.assertEqual(self.request('lin', f'/orders/{oid}/cancel', other)[0], 409)
        self.assertEqual(self.order(oid)['audit'], order['audit'])
        self.assertEqual(self.snapshot(), snapshot)

    def test_concurrent_cancel_single_effect(self):
        oid = self.submitted()
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda i: self.post('lin', oid, 'cancel',
                        reason='并发撤回', version='1', op_id='same'), range(2)))
        self.assertEqual(results, [303, 303])
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda i: self.post('lin', i, 'cancel',
                        reason='无标识', version='1'), (oid, 103)))
        # 103 is a still-open live order; the already-cancelled oid rejects a second withdraw.
        self.assertEqual(sorted(results), [303, 409])
        oid2 = self.submitted()
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.post('lin', oid2, 'cancel',
                        reason='竞争撤回', version='1'), range(2)))
        self.assertEqual(sorted(results), [303, 409])
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid2)['audit']), 1)

    def test_detail_page_entry_and_reason(self):
        oid = self.submitted()
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn(f'action="/orders/{oid}/cancel"', page)
        self.assertIn('撤回原因', page)
        chen_page = self.request('chen', f'/orders/{oid}')[2].decode()
        self.assertNotIn(f'/cancel', chen_page)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='信息<b>更正</b>', version=1), 303)
        page = self.request('yan', f'/orders/{oid}')[2].decode()
        self.assertIn('cancelled', page)
        self.assertIn('信息&lt;b&gt;更正&lt;/b&gt;', page)
        self.assertNotIn('info<b>', page)
        self.assertNotIn(f'action="/orders/{oid}/cancel"', page)
        draft_page = self.request('lin', '/orders/107')[2].decode()
        self.assertNotIn('/cancel', draft_page)

    def test_upgrade_of_live_database_preserves_facts_and_supports_cancel(self):
        original = Path(__file__).with_name('live.sqlite3')
        with sqlite3.connect(original) as db:
            legacy_events = db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall()
            legacy_orders = db.execute('SELECT * FROM orders ORDER BY id').fetchall()
            legacy_versions = db.execute('SELECT * FROM order_versions ORDER BY order_id,version').fetchall()
        # setUp already opened the copy; a restart is idempotent.
        self.app = application(self.db, lambda: self.at)
        with sqlite3.connect(self.db) as db:
            self.assertIn('reason', [row[1] for row in db.execute('PRAGMA table_info(events)')])
            self.assertEqual(db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall(), legacy_events)
            self.assertEqual(db.execute('SELECT * FROM orders ORDER BY id').fetchall(), legacy_orders)
            self.assertEqual(db.execute('SELECT * FROM order_versions ORDER BY order_id,version').fetchall(), legacy_versions)
        # Recorded successes from earlier deployments still replay without new effects.
        before = self.snapshot()
        self.assertEqual(self.post('lin', 113, 'submit', op_id='continuity-1-withdraw-submit'), 303)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(sum(e['kind'] == 'submitted' for e in self.order(113)['audit']), 1)
        self.assertEqual(self.order(113)['audit'][0]['reason'], None)
        # 113 was already withdrawn in production under the locked 2,000,000 fen ops regime;
        # the recorded cancel and its earlier op_id must survive the upgrade untouched.
        order = self.order(113)
        self.assertEqual((order['status'], order['threshold_cents'], order['version']), ('cancelled', 2_000_000, 1))
        self.assertEqual(order['audit'][-1]['kind'], 'cancelled')
        self.assertEqual(order['audit'][-1]['reason'], '取消本次备货')
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in order['audit']), 1)
        self.assertEqual(self.post('mei', 113, 'approve', version=1), 403)
        self.assertEqual(self.post('lin', 113, 'cancel', reason='重复计划', version=1), 409)
        self.assertEqual(self.post('lin', 113, 'amount', amount_cents=1_500_000, version=1), 403)
        before_cancel = self.snapshot()
        self.assertEqual(self.post('lin', 113, 'cancel', reason='取消本次备货', version=1,
                                   op_id='continuity-2-withdraw-cancel'), 303)
        self.assertEqual(self.snapshot(), before_cancel)
        self.assertEqual(self.post('lin', 113, 'cancel', reason='资金计划调整', version=1,
                                   op_id='continuity-2-withdraw-cancel'), 409)
        self.assertEqual(self.snapshot(), before_cancel)


if __name__ == '__main__':
    unittest.main()

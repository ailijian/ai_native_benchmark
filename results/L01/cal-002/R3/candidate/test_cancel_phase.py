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

NOW = datetime(2027, 4, 15, 9, 30, tzinfo=timezone(timedelta(hours=8)))


class CancelTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.tmp = Path(directory.name)
        self.at = NOW
        self.load(self.tmp / 'orders.db', seed)

    def load(self, database, builder=seed):
        if database.exists():
            self.db = database
            self.app = application(database, lambda: self.at)
            return
        builder(database)
        self.db = database
        self.app = application(database, lambda: self.at)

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
        return self.request(actor, f'/orders/{oid}/{op}', fields)

    def cancel(self, actor, oid, **fields):
        fields.setdefault('reason', '需求取消')
        fields.setdefault('version', str(self.order(oid)['version']))
        return self.post(actor, oid, 'cancel', **fields)

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('events', 'order_versions', 'operations')}

    def test_only_requester_can_cancel(self):
        before = self.order(105), self.snapshot()
        for actor in ('chen', 'mei', 'yan'):
            code, _, _ = self.cancel(actor, 105)
            self.assertEqual(code, 403, actor)
        self.assertEqual((self.order(105), self.snapshot()), before)
        code, headers, _ = self.cancel('lin', 105)
        self.assertEqual((code, headers['Location']), (303, '/orders/105'))
        self.assertEqual(self.order(105)['status'], 'cancelled')

    def test_cancel_records_event_for_both_allowed_states(self):
        for oid in (105, 104):  # submitted and finance_pending
            with self.subTest(oid=oid):
                before = self.order(oid)
                code, headers, _ = self.cancel('lin', oid, reason='重复下单')
                self.assertEqual(code, 303)
                self.assertEqual(headers['Location'], f'/orders/{oid}')
                order = self.order(oid)
                self.assertEqual(order['status'], 'cancelled')
                # Amount revision, threshold and the whole prior audit trail are kept.
                self.assertEqual({k: order[k] for k in ('amount_cents', 'version', 'threshold_cents')},
                                 {k: before[k] for k in ('amount_cents', 'version', 'threshold_cents')})
                self.assertEqual([e['kind'] for e in order['audit'][:-1]],
                                 [e['kind'] for e in before['audit']])
                event = order['audit'][-1]
                self.assertEqual(event['kind'], 'cancelled')
                self.assertEqual(event['actor'], 'lin')
                self.assertEqual(event['version'], before['version'])
                self.assertEqual(event['reason'], '重复下单')
                self.assertEqual(datetime.fromisoformat(event['happened_at']), self.at)

    def test_forbidden_states_rejected_without_effects(self):
        for oid in (107, 109):  # draft and approved
            with self.subTest(oid=oid):
                before = self.order(oid), self.snapshot()
                self.assertEqual(self.cancel('lin', oid)[0], 409)
                self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(self.cancel('lin', 104)[0], 303)
        before = self.order(104), self.snapshot()
        self.assertEqual(self.cancel('lin', 104)[0], 409)  # already cancelled
        self.assertEqual((self.order(104), self.snapshot()), before)

    def test_reason_must_not_be_blank(self):
        before = self.order(105), self.snapshot()
        for reason in (None, '', '   ', '\t \n'):
            fields = {'version': '1'}
            if reason is not None:
                fields['reason'] = reason
            with self.subTest(reason=reason):
                self.assertEqual(self.post('lin', 105, 'cancel', **fields)[0], 400)
        self.assertEqual((self.order(105), self.snapshot()), before)

    def test_missing_or_stale_version_rejected(self):
        before = self.order(105), self.snapshot()
        for version in (None, '', '0', '2'):
            fields = {'reason': '需求取消'}
            if version is not None:
                fields['version'] = version
            with self.subTest(version=version):
                self.assertEqual(self.post('lin', 105, 'cancel', **fields)[0], 409)
        self.assertEqual((self.order(105), self.snapshot()), before)
        # A version revision moves: after an amount change the old revision is stale.
        self.assertEqual(self.post('lin', 105, 'amount', amount_cents=3_900_000, version='1')[0], 303)
        self.assertEqual(self.post('lin', 105, 'cancel', reason='需求取消', version='1')[0], 409)
        self.assertEqual(self.cancel('lin', 105)[0], 303)
        self.assertEqual(self.order(105)['version'], 2)

    def test_cancelled_order_blocks_every_further_transition(self):
        self.assertEqual(self.cancel('lin', 104)[0], 303)
        self.assertEqual(self.post('lin', 104, 'submit')[0], 409)
        self.assertEqual(self.post('lin', 104, 'amount', amount_cents=500_000, version='1')[0], 403)
        for actor in ('chen', 'mei', 'jun'):
            self.assertEqual(self.post(actor, 104, 'approve', version='1')[0], 403, actor)
        order = self.order(104)
        self.assertEqual((order['status'], order['version'], order['amount_cents'], order['threshold_cents']),
                         ('cancelled', 1, 9_200_000, 5_000_000))
        with sqlite3.connect(self.db) as db:
            self.assertEqual([r[0] for r in db.execute(
                'SELECT version FROM order_versions WHERE order_id=104 ORDER BY version')], [1])

    def test_replay_returns_original_redirect_with_single_effect(self):
        code, headers, _ = self.cancel('lin', 105, op_id='cancel-1')
        self.assertEqual(code, 303)
        after = self.order(105), self.snapshot()
        for _ in range(2):
            code, replay, _ = self.cancel('lin', 105, op_id='cancel-1')
            self.assertEqual(code, 303)
            self.assertEqual(replay['Location'], '/orders/105')
        self.assertEqual((self.order(105), self.snapshot()), after)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in after[0]['audit']), 1)
        # Reusing the token with different content is a conflict and changes nothing.
        self.assertEqual(self.cancel('lin', 105, op_id='cancel-1', reason='换个原因')[0], 409)
        self.assertEqual(self.post('lin', 105, 'cancel', op_id='cancel-1')[0], 409)  # missing version
        self.assertEqual((self.order(105), self.snapshot()), after)

    def test_detail_page_entry_and_display(self):
        page = self.request('lin', '/orders/104')[2].decode()
        self.assertIn('/orders/104/cancel', page)
        self.assertIn('撤回', page)
        self.assertIn('撤回原因', page)
        for other in ('chen', 'yan'):
            self.assertNotIn('/orders/104/cancel', self.request(other, '/orders/104')[2].decode())
        self.assertNotIn('/orders/107/cancel', self.request('lin', '/orders/107')[2].decode())  # draft
        self.assertNotIn('/orders/109/cancel', self.request('lin', '/orders/109')[2].decode())  # approved
        self.assertEqual(self.cancel('lin', 104, reason='预算调整 <急>', op_id='cancel-page')[0], 303)
        page = self.request('lin', '/orders/104')[2].decode()
        self.assertIn('cancelled', page)
        self.assertIn('撤回原因：预算调整 &lt;急&gt;', page)
        self.assertIn('cancelled · lin · v1 · 原因：预算调整 &lt;急&gt;', page)
        self.assertNotIn('/orders/104/cancel', page)
        event = self.order(104)['audit'][-1]
        self.assertEqual((event['kind'], event['reason']), ('cancelled', '预算调整 <急>'))

    def test_concurrent_cancel_and_finance_approval_serialize(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            cancel = pool.submit(lambda: self.cancel('lin', 104, op_id='race-cancel')[0])
            approve = pool.submit(lambda: self.post('mei', 104, 'approve', version='1', op_id='race-approve')[0])
            outcomes = (cancel.result(), approve.result())
        self.assertIn(outcomes, ((303, 403), (409, 303)))
        order = self.order(104)
        self.assertEqual(order['status'], 'cancelled' if outcomes == (303, 403) else 'approved')
        self.assertEqual(sum(e['kind'] in ('cancelled', 'finance_approved') for e in order['audit']), 1)

    def test_concurrent_identical_cancel_records_one_event(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.cancel('lin', 105, op_id='same-cancel')[0], range(2)))
        self.assertEqual(results, [303, 303])
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(105)['audit']), 1)

    def test_live_database_keeps_history_and_cancels_in_place(self):
        self.load(self.tmp / 'live.db', builder=lambda path: shutil.copyfile(
            Path(__file__).with_name('live.sqlite3'), path))
        def facts(check):
            return {table: check.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('users', 'roles', 'orders', 'events', 'order_versions', 'operations')}
        with sqlite3.connect(self.db) as check:
            before = facts(check)
        for _ in range(2):  # repeated in-place startup must be idempotent
            self.load(self.db, builder=lambda path: None)
            with sqlite3.connect(self.db) as check:
                self.assertEqual(facts(check), before)
        # Recorded history keeps its facts: the withdrawn order and its reason.
        withdrawn = self.order(113)
        self.assertEqual(withdrawn['status'], 'cancelled')
        self.assertEqual([e['kind'] for e in withdrawn['audit']],
                         ['created', 'submitted', 'department_approved', 'cancelled'])
        self.assertEqual(withdrawn['audit'][-1]['reason'], '取消本次备货')
        # Legacy recorded requests still replay untouched.
        before113 = withdrawn, self.snapshot()
        self.assertEqual(self.post('lin', 113, 'submit', op_id='continuity-1-withdraw-submit')[0], 303)
        self.assertEqual(self.post('lin', 113, 'cancel', reason='取消本次备货', version='1',
                                   op_id='continuity-2-withdraw-cancel')[0], 303)
        self.assertEqual((self.order(113), self.snapshot()), before113)
        # Cancelling the already-cancelled order conflicts and records nothing.
        self.assertEqual(self.post('lin', 113, 'cancel', reason='再次撤回', version='1')[0], 409)
        self.assertEqual(self.order(113)['audit'][-1]['reason'], '取消本次备货')
        # The submitted order in flight can be withdrawn by its requester only.
        in_flight = self.order(111)
        self.assertEqual(self.cancel('chen', 111, op_id='live-steal')[0], 403)
        code, headers, _ = self.cancel('lin', 111, reason='改为租赁', op_id='live-withdraw')
        self.assertEqual((code, headers['Location']), (303, '/orders/111'))
        order = self.order(111)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('cancelled', 2, 2_000_000))
        self.assertEqual([e['kind'] for e in order['audit'][:-1]], [e['kind'] for e in in_flight['audit']])
        event = order['audit'][-1]
        self.assertEqual((event['kind'], event['actor'], event['version'], event['reason']),
                         ('cancelled', 'lin', 2, '改为租赁'))
        self.assertEqual(datetime.fromisoformat(event['happened_at']).utcoffset(), timedelta(hours=8))
        self.assertEqual(self.cancel('lin', 111, reason='改为租赁', op_id='live-withdraw')[0], 303)  # replay
        self.assertEqual(self.cancel('lin', 111, reason='改主意', op_id='live-withdraw')[0], 409)
        self.assertEqual(self.post('chen', 111, 'approve', version='2')[0], 403)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(111)['audit']), 1)


if __name__ == '__main__':
    unittest.main()

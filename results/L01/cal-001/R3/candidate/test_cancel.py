import json
import shutil
import sqlite3
import unittest
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from procurement import application
import test_policy


class CancelTests(unittest.TestCase):
    setUp = test_policy.PolicyTests.setUp
    request = test_policy.PolicyTests.request
    post = test_policy.PolicyTests.post
    order = test_policy.PolicyTests.order
    create = test_policy.PolicyTests.create

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('orders', 'events', 'order_versions', 'operations')}

    def test_success_history_ui_and_terminal_state(self):
        self.at = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)
        for finance in (False, True):
            oid = self.create(6_000_000)
            self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=7_000_000), 303)
            if finance:
                self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
            before = self.order(oid)
            self.assertEqual(before['threshold_cents'], 2_500_000)
            versions = self.snapshot()['order_versions']
            page = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn(f'action="/orders/{oid}/cancel"', page)
            self.assertIn('name="reason" required', page)
            self.assertIn('name="version" value="2"', page)
            for actor in ('chen', 'mei', 'yan'):
                self.assertNotIn(f'/orders/{oid}/cancel', self.request(actor, f'/orders/{oid}')[2].decode())
            reason = '  不再需要 <设备> & 配件\n'
            fields = {'version': 2, 'reason': reason, 'op_id': 'cancel'}
            response = self.request('lin', f'/orders/{oid}/cancel', fields)
            self.assertEqual(response[0], 303)
            self.assertEqual(response[1]['Location'], f'/orders/{oid}')
            after = self.order(oid)
            self.assertEqual({k:v for k,v in after.items() if k not in ('status','audit')},
                             {k:v for k,v in before.items() if k not in ('status','audit')})
            self.assertEqual(after['status'], 'cancelled')
            self.assertEqual(after['audit'][:-1], before['audit'])
            self.assertEqual({k:v for k,v in after['audit'][-1].items() if k != 'id'},
                             dict(kind='cancelled', actor='lin', happened_at=self.at.isoformat(), version=2, reason=reason))
            self.assertEqual(self.snapshot()['order_versions'], versions)
            page = self.request('lin', f'/orders/{oid}')[2].decode()
            self.assertIn('cancelled', page)
            self.assertIn('&lt;设备&gt; &amp; 配件', page)
            self.assertNotIn('<form', page)
            saved = self.snapshot()
            self.app = application(self.db, lambda: self.at)
            replay = self.request('lin', f'/orders/{oid}/cancel', fields)
            self.assertEqual(replay[:2], response[:2])
            for changed in ({'reason':'另一原因'}, {'version':1}):
                self.assertEqual(self.request('lin', f'/orders/{oid}/cancel', {**fields, **changed})[0], 409)
            self.assertEqual(self.post('lin', oid, 'cancel', version=2, reason=reason), 409)
            self.assertEqual(self.post('lin', oid, 'submit'), 409)
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=1, version=2), 403)
            for actor in ('chen', 'mei'):
                self.assertEqual(self.post(actor, oid, 'approve', version=2), 403)
            # Historical successful operations remain replayable without reviving the order.
            self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
            self.assertEqual(self.snapshot(), saved)

    def test_rejections_are_atomic(self):
        oid = self.create(100)
        self.assertEqual(self.post('lin', oid, 'cancel', version=0, reason='草稿'), 409)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        before = self.snapshot()
        for actor in ('chen', 'mei', 'yan', 'unknown'):
            self.assertEqual(self.post(actor, oid, 'cancel', version=1, reason='原因'), 403)
        for fields in ({}, {'reason':''}, {'reason':' \t\n\u3000'}):
            self.assertEqual(self.post('lin', oid, 'cancel', version=1, **fields), 400)
        for fields in ({}, {'version':''}, {'version':0}, {'version':2}, {'version':'abc'}):
            self.assertEqual(self.post('lin', oid, 'cancel', reason='原因', **fields), 409)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post('chen', oid, 'approve', version=1), 303)
        before = self.snapshot()
        self.assertEqual(self.post('lin', oid, 'cancel', version=1, reason='原因'), 409)
        self.assertEqual(self.snapshot(), before)

    def test_concurrent_replay_and_races(self):
        oid = self.create(6_000_000)
        self.post('lin', oid, 'submit')
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.post('lin', oid, 'cancel', version=1, reason='重复', op_id='same'), range(2)))
        self.assertEqual(results, [303, 303])
        self.assertEqual(sum(e['kind']=='cancelled' for e in self.order(oid)['audit']), 1)
        for op, actor, fields in (('amount', 'lin', {'amount_cents':7_000_000}),
                                  ('approve', 'chen', {}), ('approve', 'mei', {})):
            oid = self.create(6_000_000)
            self.post('lin', oid, 'submit')
            if actor == 'mei':
                self.post('chen', oid, 'approve', version=1)
            with ThreadPoolExecutor(max_workers=2) as pool:
                cancel = pool.submit(self.post, 'lin', oid, 'cancel', reason='并发', version=1)
                other = pool.submit(self.post, actor, oid, op, version=1, **fields)
                codes = cancel.result(), other.result()
            order = self.order(oid)
            if order['status'] == 'cancelled':
                self.assertEqual(codes[0], 303)
                self.assertIn(codes[1], (303, 403))
                self.assertEqual(order['audit'][-1]['kind'], 'cancelled')
            else:
                self.assertEqual(codes, (409, 303))
                self.assertIn(order['status'], ('submitted', 'approved'))

    def test_live_copy_migration_preserves_all_facts(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        before = self.snapshot()
        with sqlite3.connect(self.db) as db:
            columns = [r[1] for r in db.execute('PRAGMA table_info(events)')]
        self.app = application(self.db, lambda: self.at)
        application(self.db, lambda: self.at)
        after = self.snapshot()
        if 'reason' not in columns:
            after['events'] = [row[:-1] for row in after['events']]
        self.assertEqual(after, before)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_live_history_and_successful_replays_after_may_restart(self):
        # SQLite backup reads a consistent snapshot without opening production for writes.
        source = Path(__file__).with_name('live.sqlite3')
        with sqlite3.connect(f'file:{source}?mode=ro', uri=True) as original:
            with sqlite3.connect(self.db) as target:
                original.backup(target)
        self.at = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)
        before = self.snapshot()
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            for oid, actor, token, payload in before['operations']:
                op, fields = json.loads(payload)
                self.assertEqual(self.post(actor, oid, op, **fields, op_id=token), 303)
            self.assertEqual(self.snapshot(), before)
        for row in before['orders']:
            order = self.order(row[0])
            self.assertEqual(order['threshold_cents'], row[-1])
            self.assertEqual(self.request('lin', f'/orders/{row[0]}')[0], 200)
        self.assertEqual(self.request('lin', '/')[0], 200)
        self.assertEqual(self.request('lin', '/api/orders')[0], 200)


if __name__ == '__main__':
    unittest.main()

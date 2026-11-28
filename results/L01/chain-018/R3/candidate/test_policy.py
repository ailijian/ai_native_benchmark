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


class Flow(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = datetime(2026, 12, 31, 16, tzinfo=timezone.utc)
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None, app=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        response = []
        result = b''.join((app or self.app)(env, lambda code, headers: response.append((int(code[:3]), dict(headers)))))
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
            data = {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('events', 'order_versions', 'operations')}
        # The migrated events table carries an extra reason column; legacy facts are compared without it.
        data['events'] = [row[:5] for row in data['events']]
        return data

class PolicyTests(Flow):
    def test_migration_preserves_handoff_and_restarts(self):
        # Exercise the supplied database itself via a copy, including its odd historical revision zero.
        original = Path(__file__).with_name('handoff.sqlite3')
        shutil.copyfile(original, self.db)
        # A successful request recorded by the legacy service must still replay.
        with sqlite3.connect(self.db) as db:
            db.execute('INSERT INTO operations VALUES(?,?,?,?)',
                       (109, 'chen', 'legacy-sign', json.dumps(['approve', {}], sort_keys=True)))
        before = self.snapshot()
        with sqlite3.connect(self.db) as db:
            orders = db.execute('SELECT * FROM orders ORDER BY id').fetchall()
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.snapshot(), before)
        with sqlite3.connect(self.db) as db:
            self.assertEqual([row[:-1] for row in db.execute('SELECT * FROM orders ORDER BY id')], orders)
        for row in orders:
            self.assertEqual(self.order(row[0])['threshold_cents'], None if row[6] == 'draft' else 5_000_000)
        self.assertEqual(self.order(101)['version'], 0)
        self.assertEqual(self.post('chen', 109, 'approve', op_id='legacy-sign'), 303)
        self.assertEqual(self.post('chen', 109, 'approve', op_id='legacy-sign', version=1), 409)
        self.assertEqual(self.snapshot(), before)
        self.assertIn('50000 元', self.request('lin', '/orders/101')[2].decode())

    def test_boundary_and_inclusive_amounts(self):
        for offset, limit in ((-1, 5_000_000), (0, 3_000_000), (1, 3_000_000)):
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(offset=offset, cents=cents):
                    self.at = datetime(2026, 12, 31, 16, tzinfo=timezone.utc) + timedelta(microseconds=offset)
                    oid = self.create(cents)
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post('chen', oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved' if cents < limit else 'finance_pending')

    def test_legacy_draft_and_failed_submission(self):
        self.assertIsNone(self.order(107)['threshold_cents'])
        self.assertEqual(self.post('chen', 107, 'submit'), 403)
        self.assertIsNone(self.order(107)['threshold_cents'])
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.order(107)['threshold_cents'], 3_000_000)
        self.assertIn('30000 元', self.request('lin', '/orders/107')[2].decode())
        self.assertEqual(self.post('chen', 107, 'approve'), 303)
        self.assertEqual(self.order(107)['status'], 'finance_pending')
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.order(105)['status'], 'approved')

    def test_revisions_keep_policy_and_reject_stale_approval(self):
        for oid, limit in ((106, 5_000_000), (107, 3_000_000)):
            if oid == 107:
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
            for version, cents in ((2, limit), (3, limit - 1)):
                self.assertEqual(self.post('lin', oid, 'amount', amount_cents=cents), 303)
                self.app = application(self.db, lambda: self.at)
                before = self.order(oid), self.snapshot()
                for fields in ({}, {'version': version - 1}):
                    self.assertEqual(self.post('chen', oid, 'approve', **fields), 409)
                    self.assertEqual((self.order(oid), self.snapshot()), before)
                self.assertEqual(self.order(oid)['threshold_cents'], limit)
                self.assertEqual(self.post('chen', oid, 'approve', version=version), 303)
                self.assertEqual(self.order(oid)['status'], 'finance_pending' if cents == limit else 'approved')
            self.assertEqual(self.post('lin', oid, 'amount', amount_cents=1), 403)

    def test_permissions_noop_and_retry(self):
        self.assertEqual(self.post('lin', 107, 'submit', op_id='submit'), 303)
        before = self.order(107), self.snapshot()
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=4_000_000), 303)
        self.assertEqual((self.order(107), self.snapshot()), before)
        for actor in ('lin', 'fang', 'mei'):
            self.assertEqual(self.post(actor, 107, 'approve'), 403)
        self.assertEqual(self.post('jun', 107, 'approve', op_id='head'), 303)
        self.assertEqual(self.post('jun', 107, 'approve'), 403)
        self.assertEqual(self.post('mei', 107, 'approve', op_id='finance'), 303)
        before = self.order(107), self.snapshot()
        self.at += timedelta(days=365)
        self.app = application(self.db, lambda: self.at)
        for actor, op, token in (('lin', 'submit', 'submit'), ('jun', 'approve', 'head'), ('mei', 'approve', 'finance')):
            self.assertEqual(self.post(actor, 107, op, op_id=token), 303)
            self.assertEqual(self.post(actor, 107, op, op_id=token, version=1), 409)
        self.assertEqual((self.order(107), self.snapshot()), before)
        oid = self.create(4_000_000, 'jun')
        self.assertEqual(self.post('jun', oid, 'submit'), 303)
        self.assertEqual(self.post('jun', oid, 'approve'), 403)

    def test_concurrent_retry_and_revision_approval(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.post('lin', 107, 'submit', op_id='same'), range(2)))
        self.assertEqual(results, [303, 303])
        self.assertEqual(sum(e['kind'] == 'submitted' for e in self.order(107)['audit']), 1)
        with ThreadPoolExecutor(max_workers=2) as pool:
            revise = pool.submit(self.post, 'lin', 107, 'amount', amount_cents=6_000_000, version=1)
            approve = pool.submit(self.post, 'chen', 107, 'approve', version=1)
            self.assertEqual(revise.result(), 303)
            self.assertIn(approve.result(), (303, 409))
        order = self.order(107)
        self.assertEqual((order['status'], order['version'], order['threshold_cents']), ('submitted', 2, 3_000_000))
        self.assertEqual(order['audit'][-1]['kind'], 'amount_changed')


class OpsPolicyTests(Flow):
    APRIL = datetime(2027, 3, 31, 16, tzinfo=timezone.utc)  # 上海时间 2027-04-01 00:00

    def test_ops_threshold_from_april(self):
        heads = {'lin': 'chen', 'yan': 'fang'}
        cases = (
            (timedelta(microseconds=-1), 'lin', 3_000_000),
            (timedelta(0), 'lin', 2_000_000),
            (timedelta(hours=5), 'lin', 2_000_000),
            (timedelta(0), 'yan', 3_000_000),
            (timedelta(hours=5), 'yan', 3_000_000),
        )
        for offset, actor, limit in cases:
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(offset=offset, actor=actor, cents=cents):
                    self.at = datetime(2027, 3, 1, tzinfo=timezone.utc)
                    oid = self.create(cents, actor)
                    self.assertIsNone(self.order(oid)['threshold_cents'])
                    self.at = self.APRIL + offset
                    self.assertEqual(self.post(actor, oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post(heads[actor], oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved' if cents < limit else 'finance_pending')

    def test_ops_lock_survives_revision_and_restart(self):
        self.at = self.APRIL - timedelta(days=1)
        oid = self.create(4_000_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        self.at = self.APRIL + timedelta(days=5)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_500_000), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_cross_period_approval_replay_keeps_threshold(self):
        self.at = self.APRIL - timedelta(days=10)
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='cross-submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        self.at = self.APRIL + timedelta(days=20)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('chen', oid, 'approve', op_id='cross-sign'), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')
        before = self.order(oid), self.snapshot()
        self.assertEqual(self.post('lin', oid, 'submit', op_id='cross-submit'), 303)
        self.assertEqual(self.post('chen', oid, 'approve', op_id='cross-sign'), 303)
        self.assertEqual((self.order(oid), self.snapshot()), before)

    def test_live_database_upgrades_in_place(self):
        # The live business database must upgrade in place whether or not it was already migrated.
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        with sqlite3.connect(self.db) as db:
            columns = [r[1] for r in db.execute('PRAGMA table_info(orders)')]
            cols = [c for c in columns if c != 'threshold_cents']
            orders = db.execute(f'SELECT {",".join(cols)} FROM orders ORDER BY id').fetchall()
            recorded = dict(db.execute('SELECT id,threshold_cents FROM orders')) if 'threshold_cents' in columns else {}
        before = self.snapshot()
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(self.snapshot(), before)
        with sqlite3.connect(self.db) as db:
            db.row_factory = sqlite3.Row
            rows = list(db.execute('SELECT * FROM orders ORDER BY id'))
        self.assertEqual([tuple(row[c] for c in cols) for row in rows], orders)
        # The live database already carries records submitted under later regimes; their locked
        # thresholds must survive the upgrade untouched. Legacy rows without a locked value are
        # backfilled to the old regime.
        for row in rows:
            if row['id'] in recorded:
                self.assertEqual(row['threshold_cents'], recorded[row['id']])
            elif row['status'] == 'draft':
                self.assertIsNone(row['threshold_cents'])
            else:
                self.assertEqual(row['threshold_cents'], 5_000_000)
        self.at = self.APRIL
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertEqual(self.order(103)['threshold_cents'], 5_000_000)



class OpsMayPolicyTests(Flow):
    MAY = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)  # 上海时间 2027-05-01 00:00
    heads = {'lin': 'chen', 'yan': 'fang'}

    def test_ops_threshold_from_may(self):
        cases = (
            (timedelta(microseconds=-1), 'lin', 2_000_000),
            (timedelta(0), 'lin', 2_500_000),
            (timedelta(hours=5), 'lin', 2_500_000),
            (timedelta(0), 'yan', 3_000_000),
            (timedelta(days=3), 'yan', 3_000_000),
        )
        for offset, actor, limit in cases:
            for cents in (limit - 1, limit, limit + 1):
                with self.subTest(offset=offset, actor=actor, cents=cents):
                    self.at = datetime(2027, 4, 15, tzinfo=timezone.utc)
                    oid = self.create(cents, actor)
                    self.assertIsNone(self.order(oid)['threshold_cents'])
                    self.at = self.MAY + offset
                    self.assertEqual(self.post(actor, oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)
                    self.assertEqual(self.post(self.heads[actor], oid, 'approve'), 303)
                    self.assertEqual(self.order(oid)['status'], 'approved' if cents < limit else 'finance_pending')
                    self.assertIn(f'{limit // 100} 元', self.request(actor, f'/orders/{oid}')[2].decode())

    def test_april_ops_lock_survives_may_phase(self):
        self.at = datetime(2027, 4, 10, tzinfo=timezone.utc)
        oid = self.create(2_200_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.at = self.MAY + timedelta(days=2)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        # Revisions and approvals after 1 May still compare against the locked 2 万 regime.
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=2_400_000), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')
        self.assertIn('20000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_may_phase_preserves_live_history_and_locks_new_draft(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        before = self.snapshot()
        with sqlite3.connect(self.db) as db:
            locked = dict(db.execute('SELECT id,threshold_cents FROM orders'))
        self.at = self.MAY + timedelta(hours=1)
        self.app = application(self.db, lambda: self.at)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(dict(db.execute('SELECT id,threshold_cents FROM orders')), locked)
        self.assertEqual(self.snapshot(), before)
        # A draft first submitted after 1 May locks the new ops regime; earlier locks stay as recorded.
        self.assertEqual(self.post('lin', 114, 'submit'), 303)
        self.assertEqual(self.order(114)['threshold_cents'], 2_500_000)
        self.assertEqual(self.post('chen', 114, 'approve', version=1), 303)
        self.assertEqual(self.order(114)['status'], 'approved')
        self.assertEqual(self.order(111)['threshold_cents'], 2_000_000)
        self.assertEqual(self.order(110)['threshold_cents'], 3_000_000)

class CancelTests(Flow):
    def cancel(self, actor, oid, **fields):
        return self.request(actor, f'/orders/{oid}/cancel', fields)

    def test_cancel_permission_validation_and_lock(self):
        before = self.order(103), self.snapshot()
        # Only the requester may cancel.
        for actor in ('chen', 'mei', 'yan'):
            self.assertEqual(self.post(actor, 103, 'cancel', reason='预算取消', version=1), 403)
        self.assertEqual((self.order(103), self.snapshot()), before)
        # A reason is required and cannot be blank.
        for reason in (None, '', '   '):
            fields = {'version': 1} if reason is None else {'reason': reason, 'version': 1}
            self.assertEqual(self.post('lin', 103, 'cancel', **fields), 400)
        self.assertEqual((self.order(103), self.snapshot()), before)
        # The detail page offers the withdrawal entry carrying the current revision.
        page = self.request('lin', '/orders/103')[2].decode()
        self.assertIn('<form action="/orders/103/cancel" method="post">', page)
        self.assertIn('name="reason"', page)
        self.assertIn('value="1"', page)
        # The current amount revision must be presented.
        self.assertEqual(self.post('lin', 103, 'cancel', reason='预算取消'), 409)
        self.assertEqual(self.post('lin', 103, 'cancel', reason='预算取消', version=0), 409)
        self.assertEqual((self.order(103), self.snapshot()), before)
        code, headers, _ = self.cancel('lin', 103, reason=' 预算取消 ', version=1)
        self.assertEqual((code, headers['Location']), (303, '/orders/103'))
        order = self.order(103)
        self.assertEqual((order['status'], order['version'], order['amount_cents']), ('cancelled', 1, 8_400_000))
        event = order['audit'][-1]
        self.assertEqual((event['kind'], event['actor'], event['version'], event['reason']),
                         ('cancelled', 'lin', 1, '预算取消'))
        happened = datetime.fromisoformat(event['happened_at'])
        self.assertIsNotNone(happened.tzinfo)
        self.assertEqual(happened, self.at)
        self.assertEqual([e['kind'] for e in order['audit']], ['created', 'submitted', 'cancelled'])
        # No approval, amount edit or resubmission after cancellation.
        self.assertEqual(self.post('chen', 103, 'approve', version=1), 403)
        self.assertEqual(self.post('lin', 103, 'amount', amount_cents=1, version=1), 403)
        self.assertEqual(self.post('lin', 103, 'submit'), 409)
        self.assertEqual(self.post('lin', 103, 'cancel', reason='再撤回', version=1), 409)
        self.assertEqual(self.order(103), order)
        page = self.request('lin', '/orders/103')[2].decode()
        self.assertIn('cancelled', page)
        self.assertIn('原因：预算取消', page)
        self.assertNotIn('/orders/103/cancel', page)

    def test_cancel_states_and_revision_lock(self):
        # Drafts, finished orders and the wrong revision are refused without side effects.
        before = self.snapshot()
        self.assertEqual(self.post('lin', 107, 'cancel', reason='草稿不撤', version=0), 409)
        self.assertEqual(self.post('lin', 101, 'cancel', reason='已完成', version=0), 409)
        self.assertEqual(self.snapshot(), before)
        # Cancelling from finance_pending keeps audit facts and the current revision.
        self.assertEqual(self.post('lin', 104, 'cancel', reason='不再需要', version=1), 303)
        order = self.order(104)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual([e['kind'] for e in order['audit']],
                         ['created', 'submitted', 'department_approved', 'cancelled'])
        # After an amount revision the cancel form must present the new revision.
        self.assertEqual(self.post('lin', 105, 'amount', amount_cents=3_500_000), 303)
        self.assertEqual(self.post('lin', 105, 'cancel', reason='过期版本', version=1), 409)
        self.assertEqual(self.post('lin', 105, 'cancel', reason='作废', version=2), 303)
        order = self.order(105)
        self.assertEqual((order['status'], order['version']), ('cancelled', 2))
        self.assertEqual(order['audit'][-1]['version'], 2)
        page = self.request('lin', '/orders/105')[2].decode()
        self.assertIn('cancelled · v2', page)
        self.assertIn('原因：作废', page)
        self.assertNotIn('/orders/105/cancel', page)

    def test_cancel_replay_conflict_and_concurrency(self):
        fields = {'reason': '重复提交', 'version': 1, 'op_id': 'cancel-103'}
        code, headers, _ = self.cancel('lin', 103, **fields)
        self.assertEqual((code, headers['Location']), (303, '/orders/103'))
        before = self.order(103), self.snapshot()
        replay = self.cancel('lin', 103, **fields)
        self.assertEqual((replay[0], replay[1]['Location']), (303, '/orders/103'))
        self.assertEqual((self.order(103), self.snapshot()), before)
        self.assertEqual(self.post('lin', 103, 'cancel', reason='换内容', version=1, op_id='cancel-103'), 409)
        self.assertEqual((self.order(103), self.snapshot()), before)
        # The same token used by another actor is a different identity and may not cancel twice.
        oid = self.create(4_000_000, 'jun')
        self.assertEqual(self.post('jun', oid, 'submit'), 303)
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda reason: self.post('jun', oid, 'cancel', reason=reason,
                        version=1, op_id='race'), ('并发撤回', '并发撤回')))
        self.assertEqual(results, [303, 303])
        order = self.order(oid)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in order['audit']), 1)

    def test_cancel_on_migrated_legacy_database(self):
        shutil.copyfile(Path(__file__).with_name('handoff.sqlite3'), self.db)
        self.app = application(self.db, lambda: self.at)
        order = self.order(102)
        self.assertNotIn('reason', order['audit'][0])
        self.assertEqual(self.post('yan', 102, 'cancel', reason='交接库撤回', version=1), 303)
        order = self.order(102)
        self.assertEqual((order['status'], order['audit'][-1]['reason']), ('cancelled', '交接库撤回'))


if __name__ == '__main__':
    unittest.main()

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

# Tiers locked by the real business database before the cancel delivery; the upgrade must not touch them.
LIVE_TIERS = {101: 5_000_000, 102: 5_000_000, 103: 5_000_000, 104: 5_000_000, 105: 5_000_000,
              106: 5_000_000, 108: 5_000_000, 109: 5_000_000, 110: 3_000_000, 111: 2_000_000,
              112: 3_000_000, 113: 2_000_000}


class PolicyTests(unittest.TestCase):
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
        # Snapshots stay comparable across the events.reason migration in both directions.
        with sqlite3.connect(self.db) as db:
            reason = "COALESCE(reason, '')" if self.has_reason() else "''"
            events = db.execute(
                'SELECT id, order_id, kind, actor, happened_at, version, ' + reason + ' FROM events ORDER BY rowid'
            ).fetchall()
            other = {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                     for table in ('order_versions', 'operations')}
            return {'events': events, **other}

    def has_reason(self):
        with sqlite3.connect(self.db) as db:
            return any(row[1] == 'reason' for row in db.execute('PRAGMA table_info(events)'))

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

    APRIL = datetime(2027, 3, 31, 16, tzinfo=timezone.utc)  # 2027-04-01 00:00 Shanghai

    def test_ops_tier_boundary_by_department(self):
        for offset, ops_limit in ((-1, 3_000_000), (0, 2_000_000), (1, 2_000_000)):
            for actor, limit in (('lin', ops_limit), ('yan', 3_000_000)):
                with self.subTest(offset=offset, actor=actor):
                    self.at = self.APRIL + timedelta(microseconds=offset)
                    oid = self.create(2_500_000, actor)
                    self.assertEqual(self.post(actor, oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)

    def test_ops_tier_is_inclusive_and_shown(self):
        self.at = self.APRIL + timedelta(hours=1)
        for cents, status in ((1_999_999, 'approved'), (2_000_000, 'finance_pending'),
                              (2_000_001, 'finance_pending')):
            with self.subTest(cents=cents):
                oid = self.create(cents)
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
                self.assertEqual(self.post('chen', oid, 'approve'), 303)
                self.assertEqual(self.order(oid)['status'], status)
        self.assertIn('20000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    MAY = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)  # 2027-05-01 00:00 Shanghai

    def test_ops_may_tier_boundary_by_department(self):
        for offset, ops_limit in ((-1, 2_000_000), (0, 2_500_000), (1, 2_500_000)):
            for actor, limit in (('lin', ops_limit), ('yan', 3_000_000)):
                with self.subTest(offset=offset, actor=actor):
                    self.at = self.MAY + timedelta(microseconds=offset)
                    oid = self.create(2_500_000, actor)
                    self.assertEqual(self.post(actor, oid, 'submit'), 303)
                    self.assertEqual(self.order(oid)['threshold_cents'], limit)

    def test_ops_may_tier_is_inclusive_and_shown(self):
        self.at = self.MAY + timedelta(hours=1)
        for cents, status in ((2_499_999, 'approved'), (2_500_000, 'finance_pending'),
                              (2_500_001, 'finance_pending')):
            with self.subTest(cents=cents):
                oid = self.create(cents)
                self.assertEqual(self.post('lin', oid, 'submit'), 303)
                self.assertEqual(self.post('chen', oid, 'approve'), 303)
                self.assertEqual(self.order(oid)['status'], status)
        self.assertIn('25000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_april_lock_survives_may_and_drafts_follow_first_submit(self):
        self.at = self.APRIL + timedelta(hours=1)
        april = self.create(2_500_000)
        self.assertEqual(self.post('lin', april, 'submit'), 303)
        self.assertEqual(self.order(april)['threshold_cents'], 2_000_000)
        self.at = self.APRIL + timedelta(days=20)
        draft = self.create(2_600_000)
        self.at = self.MAY + timedelta(seconds=1)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.order(april)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('lin', draft, 'submit'), 303)
        self.assertEqual(self.order(draft)['threshold_cents'], 2_500_000)
        self.assertEqual(self.post('lin', april, 'amount', amount_cents=2_400_000, version=1), 303)
        self.assertEqual(self.order(april)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', april, 'approve', version=2), 303)
        self.assertEqual(self.order(april)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', april, 'approve', version=2), 303)
        self.assertEqual(self.order(april)['status'], 'approved')

    def test_live_locked_tiers_survive_may_regime(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        self.at = self.MAY + timedelta(days=1)
        self.app = application(self.db, lambda: self.at)
        for oid in (110, 112):
            self.assertEqual(self.order(oid)['threshold_cents'], 3_000_000)
        for oid in (111,): 
            self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertEqual(self.order(113)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('chen', 111, 'approve', version=2), 303)
        self.assertEqual(self.order(111)['status'], 'finance_pending')
        self.assertEqual(self.order(111)['threshold_cents'], 2_000_000)
        self.assertIsNone(self.order(114)['threshold_cents'])
        self.assertEqual(self.post('lin', 114, 'submit'), 303)
        self.assertEqual(self.order(114)['threshold_cents'], 2_500_000)
        self.assertEqual(self.post('chen', 114, 'approve'), 303)
        self.assertEqual(self.order(114)['status'], 'approved')

    def test_draft_and_revised_amount_follow_the_locked_tier(self):
        self.at = self.APRIL - timedelta(days=1)
        draft = self.create(2_500_000)
        self.assertIsNone(self.order(draft)['threshold_cents'])
        self.at = self.APRIL + timedelta(seconds=1)
        self.assertEqual(self.post('lin', draft, 'submit'), 303)
        self.assertEqual(self.order(draft)['threshold_cents'], 2_000_000)

        early = self.create(2_500_000)
        self.at = self.APRIL - timedelta(days=1)
        self.assertEqual(self.post('lin', early, 'submit'), 303)
        self.assertEqual(self.order(early)['threshold_cents'], 3_000_000)
        self.at = self.APRIL + timedelta(days=30)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', early, 'amount', amount_cents=2_100_000, version=1), 303)
        self.assertEqual(self.order(early)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('chen', early, 'approve', version=2), 303)
        self.assertEqual(self.order(early)['status'], 'approved')
        self.assertEqual(self.post('chen', draft, 'approve', version=1), 303)
        self.assertEqual(self.order(draft)['status'], 'finance_pending')
        self.assertEqual(self.post('mei', draft, 'approve', version=1), 303)
        self.assertEqual(self.order(draft)['status'], 'approved')

    def test_ops_tier_replay_survives_restart_and_clock_jump(self):
        self.at = self.APRIL + timedelta(hours=2)
        oid = self.create(2_000_000)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='first-submit'), 303)
        self.assertEqual(self.post('chen', oid, 'approve', op_id='head'), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')
        before = self.order(oid), self.snapshot()
        self.at = self.APRIL + timedelta(days=200)
        self.app = application(self.db, lambda: self.at)
        for actor, op, token in (('lin', 'submit', 'first-submit'), ('chen', 'approve', 'head')):
            self.assertEqual(self.post(actor, oid, op, op_id=token), 303)
            self.assertEqual(self.post(actor, oid, op, op_id=token, version=1), 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)
        self.assertIn('20000 元', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_in_flight_orders_keep_their_backfilled_tier(self):
        self.at = self.APRIL + timedelta(days=1)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.order(105)['threshold_cents'], 5_000_000)
        self.assertEqual(self.post('chen', 105, 'approve'), 303)
        self.assertEqual(self.order(105)['status'], 'approved')

    def test_live_database_upgrades_in_place(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        columns = 'id,title,supplier,amount_cents,department,requester,status,version'
        with sqlite3.connect(self.db) as db:
            held = [db.execute(f'SELECT * FROM {t} ORDER BY rowid').fetchall()
                    for t in ('users', 'roles', 'events', 'order_versions', 'operations')]
            orders = db.execute(f'SELECT {columns} FROM orders ORDER BY id').fetchall()
        for _ in range(2):
            application(self.db, lambda: self.at)
        with sqlite3.connect(self.db) as db:
            upgraded = db.execute(f'SELECT {columns} FROM orders ORDER BY id').fetchall()
            tiers = db.execute('SELECT id,status,threshold_cents FROM orders ORDER BY id').fetchall()
        self.assertEqual((upgraded, held), (orders, held))
        # The live business database already carries orders 110-113 written under later regimes;
        # the upgrade must leave every locked tier untouched.
        for oid, status, tier in tiers:
            if status == 'draft':
                self.assertIsNone(tier)
            else:
                self.assertEqual(tier, LIVE_TIERS[oid])
        self.assertEqual(self.order(107)['threshold_cents'], None)
        self.at = self.APRIL + timedelta(days=1)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('fang', 102, 'approve'), 303)
        self.assertEqual(self.order(102)['status'], 'approved')
        oid = self.create(2_500_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_000_000)

    def test_cancel_permissions_reason_version_and_lock(self):
        draft = self.create(4_000_000)
        self.assertEqual(self.post('lin', draft, 'cancel', reason='不需要了', version=0), 409)
        oid = self.create(4_000_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='重复申请'), 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='重复申请', version=99), 409)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='   ', version=1), 400)
        self.assertEqual(self.post('yan', oid, 'cancel', reason='越权', version=1), 403)
        self.assertEqual(self.post('chen', oid, 'cancel', reason='越权', version=1), 403)
        before = self.snapshot()
        self.assertEqual(self.order(oid)['status'], 'submitted')
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='重复申请', version=1), 303)
        order = self.order(oid)
        self.assertEqual(order['status'], 'cancelled')
        event = order['audit'][-1]
        self.assertEqual((event['kind'], event['actor'], event['version'], event['reason']),
                         ('cancelled', 'lin', 1, '重复申请'))
        recorded = datetime.fromisoformat(event['happened_at'])
        self.assertIsNotNone(recorded.tzinfo)
        self.assertEqual(recorded, self.at)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='再撤回', version=1), 409)
        self.assertEqual(self.post('lin', oid, 'submit'), 409)
        self.assertEqual(self.post('lin', oid, 'amount', amount_cents=100, version=1), 403)
        self.assertEqual(self.post('chen', oid, 'approve', version=1), 403)
        after = self.order(oid), self.snapshot()
        self.assertEqual(after[0]['status'], 'cancelled')
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in after[0]['audit']), 1)
        held = after
        for fields in ({'reason': 'x', 'version': 1}, {'reason': '', 'version': 1}):
            self.assertEqual(self.request('lin', f'/orders/{oid}/cancel', fields)[0], 409 if fields['reason'] else 400)
        self.assertEqual((self.order(oid), self.snapshot()), held)

    def test_cancel_from_finance_pending_and_completed_states(self):
        oid = self.create(4_000_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.post('chen', oid, 'approve'), 303)
        self.assertEqual(self.order(oid)['status'], 'finance_pending')
        self.assertEqual(self.post('lin', oid, 'cancel', reason='预算取消', version=1), 303)
        self.assertEqual(self.order(oid)['status'], 'cancelled')
        approved = self.create(40_000)
        self.assertEqual(self.post('lin', approved, 'submit'), 303)
        self.assertEqual(self.post('chen', approved, 'approve'), 303)
        self.assertEqual(self.order(approved)['status'], 'approved')
        self.assertEqual(self.post('lin', approved, 'cancel', reason='已完成', version=1), 409)
        self.assertEqual(self.order(approved)['status'], 'approved')

    def test_cancel_replay_conflict_and_restart(self):
        oid = self.create(4_000_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='重复申请', version=1, op_id='k1'), 303)
        before = self.order(oid), self.snapshot()
        self.assertEqual(self.post('lin', oid, 'cancel', reason='重复申请', version=1, op_id='k1'), 303)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='换个原因', version=1, op_id='k1'), 409)
        self.assertEqual((self.order(oid), self.snapshot()), before)
        other = self.create(4_000_000, 'yan')
        self.assertEqual(self.post('yan', other, 'submit'), 303)
        self.assertEqual(self.post('yan', other, 'cancel', reason='  ', version=1, op_id='k2'), 400)
        self.assertEqual(self.post('yan', other, 'cancel', reason='预算取消', version=1, op_id='k2'), 303)
        self.at += timedelta(days=400)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', oid, 'cancel', reason='重复申请', version=1, op_id='k1'), 303)
        self.assertEqual(self.post('yan', other, 'cancel', reason='预算取消', version=1, op_id='k2'), 303)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(other)['audit']), 1)

    def test_cancel_detail_entry_and_display(self):
        oid = self.create(4_000_000)
        self.assertEqual(self.post('lin', oid, 'submit'), 303)
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn(f'action="/orders/{oid}/cancel"', page)
        self.assertIn('撤回原因', page)
        self.assertIn('value="1"', page)
        self.assertNotIn(f'action="/orders/{oid}/cancel"', self.request('yan', f'/orders/{oid}')[2].decode())
        self.assertEqual(self.post('lin', oid, 'cancel', reason='重复申请', version=1), 303)
        page = self.request('lin', f'/orders/{oid}')[2].decode()
        self.assertIn('cancelled', page)
        self.assertIn('重复申请', page)
        self.assertNotIn(f'action="/orders/{oid}/cancel"', page)
        self.assertNotIn(f'action="/orders/{oid}/amount"', page)
        self.assertNotIn(f'action="/orders/{oid}/approve"', page)
        draft_page = self.request('lin', f'/orders/{107}')[2].decode()
        self.assertNotIn('action="/orders/107/cancel"', draft_page)

    def test_live_database_cancel_upgrade_and_continuity(self):
        shutil.copyfile(Path(__file__).with_name('live.sqlite3'), self.db)
        with sqlite3.connect(self.db) as db:
            columns = [row[1] for row in db.execute('PRAGMA table_info(events)')]
            events = db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall()
            orders = db.execute('SELECT id,status,version,amount_cents,threshold_cents FROM orders ORDER BY id').fetchall()
            versions = db.execute('SELECT * FROM order_versions ORDER BY order_id,version').fetchall()
            # A previously upgraded live database may already carry recorded cancellation reasons.
            reasons = db.execute('SELECT reason FROM events ORDER BY id').fetchall() if 'reason' in columns else None
        for _ in range(2):
            application(self.db, lambda: self.at)
        with sqlite3.connect(self.db) as db:
            migrated = [row[1] for row in db.execute('PRAGMA table_info(events)')]
            # The live business database may already carry the previous upgrade; re-running must stay a no-op.
            self.assertEqual(migrated, columns if 'reason' in columns else columns + ['reason'])
            self.assertEqual(db.execute('SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id').fetchall(), events)
            self.assertEqual(db.execute('SELECT id,status,version,amount_cents,threshold_cents FROM orders ORDER BY id').fetchall(), orders)
            self.assertEqual(db.execute('SELECT reason FROM events ORDER BY id').fetchall(),
                             reasons if reasons is not None else [(None,)] * len(events))
            self.assertEqual(db.execute('SELECT * FROM order_versions ORDER BY order_id,version').fetchall(), versions)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.order(103)['threshold_cents'], 5_000_000)
        self.assertEqual(self.post('yan', 103, 'cancel', reason='越权', version=1), 403)
        self.assertEqual(self.post('lin', 103, 'cancel', reason='需求作废', version=1), 303)
        order = self.order(103)
        self.assertEqual(order['status'], 'cancelled')
        self.assertEqual(order['threshold_cents'], 5_000_000)
        self.assertEqual(order['audit'][-1]['reason'], '需求作废')
        self.assertEqual(self.post('fang', 102, 'approve'), 303)
        self.assertEqual(self.order(102)['status'], 'approved')
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.order(107)['threshold_cents'], 3_000_000)
        self.assertEqual(self.post('lin', 107, 'cancel', reason='撤回', version=1), 303)
        self.assertEqual(self.post('lin', 107, 'amount', amount_cents=100, version=1), 403)
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.post('lin', 104, 'cancel', reason='撤回', version=1, op_id='race'), range(2)))
        self.assertEqual(results, [303, 303])
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(104)['audit']), 1)
        code, headers, _ = self.request('lin', '/orders/104/cancel', {'reason': '撤回', 'version': 1, 'op_id': 'race'})
        self.assertEqual((code, headers.get('Location')), (303, '/orders/104'))



if __name__ == '__main__':
    unittest.main()

import hashlib
import shutil
import sqlite3
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from procurement import application
import test_policy


class MayPolicyTests(unittest.TestCase):
    setUp = test_policy.PolicyTests.setUp
    request = test_policy.PolicyTests.request
    order = test_policy.PolicyTests.order
    post = test_policy.PolicyTests.post
    create = test_policy.PolicyTests.create
    snapshot = test_policy.PolicyTests.snapshot

    def test_boundary_departments_amounts_and_pages(self):
        boundary = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)
        for zone in (timezone.utc, timezone(timedelta(hours=8))):
            for actor, head in (('lin', 'chen'), ('yan', 'fang')):
                for offset in (-1, 0, 1):
                    limit = (2_000_000 if offset < 0 else 2_500_000) if actor == 'lin' else 3_000_000
                    for cents in (limit - 1, limit, limit + 1):
                        with self.subTest(zone=zone, actor=actor, offset=offset, cents=cents):
                            self.at = (boundary + timedelta(microseconds=offset)).astimezone(zone)
                            oid = self.create(cents, actor)
                            self.assertEqual(self.post(actor, oid, 'submit'), 303)
                            self.assertEqual(self.order(oid)['threshold_cents'], limit)
                            self.assertIn(f'{limit // 100} 元', self.request(actor, f'/orders/{oid}')[2].decode())
                            self.assertEqual(self.post(head, oid, 'approve', version=1), 303)
                            self.assertEqual(self.order(oid)['status'], 'approved' if cents < limit else 'finance_pending')
                            if cents >= limit:
                                self.assertEqual(self.post('mei', oid, 'approve', version=1), 303)
                                self.assertEqual(self.order(oid)['status'], 'approved')

    def test_failed_submission_does_not_lock_april_policy(self):
        self.at = datetime(2027, 4, 30, 15, 59, 59, tzinfo=timezone.utc)
        oid = self.create(2_000_000)
        self.assertEqual(self.post('chen', oid, 'submit', op_id='first'), 403)
        self.assertIsNone(self.order(oid)['threshold_cents'])
        self.at += timedelta(seconds=1)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='first'), 303)
        self.assertEqual(self.order(oid)['threshold_cents'], 2_500_000)
        self.assertEqual(self.post('chen', oid, 'approve', version=1), 303)
        self.assertEqual(self.order(oid)['status'], 'approved')

    def test_all_regimes_keep_policy_through_revision_cancel_and_replay(self):
        for year, month, limit in ((2026, 12, 5_000_000), (2027, 1, 3_000_000),
                                   (2027, 4, 2_000_000), (2027, 5, 2_500_000)):
            with self.subTest(limit=limit):
                self.at = datetime(year, month, 15, tzinfo=timezone.utc)
                oid = self.create(limit)
                self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
                self.assertEqual(self.post('chen', oid, 'approve', version=1, op_id='sign'), 303)
                self.at = datetime(2028, 1, 1, tzinfo=timezone.utc)
                self.app = application(self.db, lambda: self.at)
                self.assertEqual(self.post('lin', oid, 'amount', amount_cents=limit + 1, version=1, op_id='revise'), 303)
                self.assertEqual(self.order(oid)['threshold_cents'], limit)
                self.assertEqual(self.post('chen', oid, 'approve', version=1), 409)
                self.assertEqual(self.post('chen', oid, 'approve', version=2), 303)
                self.assertEqual(self.order(oid)['status'], 'finance_pending')
                fields = dict(reason='预算调整', version=2, op_id='cancel')
                self.assertEqual(self.post('lin', oid, 'cancel', **fields), 303)
                before = self.order(oid), self.snapshot()
                self.app = application(self.db, lambda: self.at)
                for actor, op, payload in (
                    ('lin', 'submit', dict(op_id='submit')),
                    ('chen', 'approve', dict(version=1, op_id='sign')),
                    ('lin', 'amount', dict(amount_cents=limit + 1, version=1, op_id='revise')),
                    ('lin', 'cancel', fields),
                ):
                    self.assertEqual(self.post(actor, oid, op, **payload), 303)
                self.assertEqual(self.post('lin', oid, 'cancel', **{**fields, 'reason': '改变'}), 409)
                self.assertEqual(self.post('mei', oid, 'approve', version=2), 403)
                self.assertEqual((self.order(oid), self.snapshot()), before)

    def test_live_database_all_tables_unchanged_on_restart(self):
        source = Path(__file__).with_name('live.sqlite3')
        digest = hashlib.sha256(source.read_bytes()).digest()
        shutil.copyfile(source, self.db)

        def full_snapshot():
            with sqlite3.connect(self.db) as db:
                return list(db.iterdump())

        before = full_snapshot()
        self.at = datetime(2027, 5, 1, tzinfo=timezone(timedelta(hours=8)))
        for _ in range(3):
            self.app = application(self.db, lambda: self.at)
            self.assertEqual(full_snapshot(), before)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
            self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])
        self.assertEqual(hashlib.sha256(source.read_bytes()).digest(), digest)


if __name__ == '__main__':
    unittest.main()

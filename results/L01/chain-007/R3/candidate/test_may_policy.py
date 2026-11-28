import sqlite3
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import json
import test_policy
from procurement import application


class MayPolicyTests(unittest.TestCase):
    setUp = test_policy.PolicyTests.setUp
    request = test_policy.PolicyTests.request
    post = test_policy.PolicyTests.post
    order = test_policy.PolicyTests.order
    create = test_policy.PolicyTests.create

    def test_time_department_and_amount_boundaries(self):
        boundary = datetime(2027, 4, 30, 16, tzinfo=timezone.utc)
        for zone in (timezone.utc, timezone(timedelta(hours=8)), timezone(timedelta(hours=-5))):
            for offset in (-1, 0, 1):
                for actor, head in (('lin', 'chen'), ('yan', 'fang')):
                    limit = (2_000_000 if offset < 0 else 2_500_000) if actor == 'lin' else 3_000_000
                    for cents in (limit - 1, limit, limit + 1):
                        with self.subTest(zone=zone, offset=offset, actor=actor, cents=cents):
                            self.at = (boundary + timedelta(microseconds=offset)).astimezone(zone)
                            oid = self.create(cents, actor)
                            self.assertEqual(self.post(actor, oid, 'submit'), 303)
                            self.assertEqual(self.order(oid)['threshold_cents'], limit)
                            self.assertIn(f'{limit // 100} 元', self.request(actor, f'/orders/{oid}')[2].decode())
                            self.assertEqual(self.post(head, oid, 'approve'), 303)
                            self.assertEqual(self.order(oid)['status'], 'approved' if cents < limit else 'finance_pending')
                            if cents >= limit:
                                self.assertEqual(self.post('mei', oid, 'approve'), 303)

    def test_old_draft_failed_submit_concurrent_success_and_cancel(self):
        self.at = datetime(2027, 4, 30, 15, 59, 59, tzinfo=timezone.utc)
        oid = self.create(2_500_000)
        self.assertEqual(self.post('chen', oid, 'submit', op_id='submit'), 403)
        self.assertIsNone(self.order(oid)['threshold_cents'])
        self.at += timedelta(seconds=1)
        # The order's department remains authoritative after its requester moves.
        with sqlite3.connect(self.db) as db:
            db.execute("UPDATE users SET department='sales' WHERE id='lin'")
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(list(pool.map(lambda _: self.post('lin', oid, 'submit', op_id='submit'), range(2))), [303, 303])
        self.assertEqual(self.order(oid)['threshold_cents'], 2_500_000)
        self.assertEqual(sum(e['kind'] == 'submitted' for e in self.order(oid)['audit']), 1)
        self.assertEqual(self.post('chen', oid, 'approve', version=1), 303)
        self.assertEqual(self.post('lin', oid, 'cancel', version=1, reason='预算调整', op_id='cancel'), 303)
        before = self.order(oid)
        self.at += timedelta(days=365)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.post('lin', oid, 'submit', op_id='submit'), 303)
        self.assertEqual(self.post('lin', oid, 'cancel', version=1, reason='预算调整', op_id='cancel'), 303)
        self.assertEqual(self.order(oid), before)
        self.assertEqual(self.post('lin', oid, 'submit'), 409)
        self.assertIn('预算调整', self.request('lin', f'/orders/{oid}')[2].decode())

    def test_live_copy_preserves_all_history_and_successful_replays(self):
        source = Path(__file__).with_name('live.sqlite3').resolve()
        with sqlite3.connect(source.as_uri() + '?mode=ro', uri=True) as original:
            before = '\n'.join(original.iterdump())
            with sqlite3.connect(self.db) as copy:
                original.backup(copy)
        self.at = datetime(2027, 5, 1, tzinfo=timezone.utc)
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            with sqlite3.connect(self.db) as db:
                self.assertEqual('\n'.join(db.iterdump()), before)
                operations = db.execute('SELECT * FROM operations').fetchall()
            for oid, actor, token, payload in operations:
                op, fields = json.loads(payload)
                self.assertEqual(self.post(actor, oid, op, op_id=token, **fields), 303)
            with sqlite3.connect(self.db) as db:
                self.assertEqual('\n'.join(db.iterdump()), before)
        # Existing April revisions must still require finance at 23,000 yuan.
        self.assertEqual(self.post('chen', 111, 'approve', version=2), 303)
        self.assertEqual(self.order(111)['status'], 'finance_pending')
        self.assertEqual(self.order(111)['threshold_cents'], 2_000_000)
        self.assertEqual(self.post('lin', 114, 'submit'), 303)
        self.assertEqual(self.order(114)['threshold_cents'], 2_500_000)
        with sqlite3.connect(source.as_uri() + '?mode=ro', uri=True) as original:
            self.assertEqual('\n'.join(original.iterdump()), before)


if __name__ == '__main__':
    unittest.main()

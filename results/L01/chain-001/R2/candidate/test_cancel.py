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


class CancellationTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)
        self.at = datetime(2027, 4, 1, tzinfo=timezone(timedelta(hours=8)))
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, fields=None):
        body = urlencode(fields or {}).encode()
        response = []
        env = {'REQUEST_METHOD': 'GET' if fields is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_TYPE': 'application/x-www-form-urlencoded',
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        result = b''.join(self.app(env, lambda status, headers: response.append((int(status[:3]), dict(headers)))))
        return *response[0], result

    def post(self, actor, oid, op, **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def order(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('orders', 'events', 'order_versions', 'operations', 'cancellation_reasons')}

    def test_cancellation_preserves_facts_and_is_terminal(self):
        for finance in (False, True):
            with self.subTest(finance=finance):
                oid = 106 if not finance else 107
                if finance:
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.post('chen', oid, 'approve', version=1), 303)
                before = self.order(oid)
                facts = self.snapshot()
                reason = '  需求取消 <script>alert(1)</script>\n'
                code, headers, _ = self.request('lin', f'/orders/{oid}/cancel',
                                               {'reason': reason, 'version': before['version']})
                self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
                after = self.order(oid)
                self.assertEqual({k:v for k,v in after.items() if k not in ('status', 'audit')},
                                 {k:v for k,v in before.items() if k not in ('status', 'audit')})
                self.assertEqual(after['status'], 'cancelled')
                self.assertEqual(after['audit'][:-1], before['audit'])
                event = after['audit'][-1]
                self.assertEqual({k:v for k,v in event.items() if k != 'id'},
                                 dict(kind='cancelled', actor='lin', happened_at=self.at.isoformat(),
                                      version=before['version'], reason=reason))
                self.assertEqual(self.snapshot()['order_versions'], facts['order_versions'])
                page = self.request('lin', f'/orders/{oid}')[2].decode()
                self.assertIn('cancelled', page)
                self.assertIn('&lt;script&gt;', page)
                self.assertNotIn('<form', page)
                frozen = self.snapshot()
                for actor, op, fields, expected in (
                    ('lin', 'cancel', {'reason': 'again', 'version': before['version']}, 409),
                    ('lin', 'submit', {}, 409),
                    ('lin', 'amount', {'amount_cents': 1}, 403),
                    ('chen', 'approve', {'version': before['version']}, 403),
                    ('mei', 'approve', {'version': before['version']}, 403)):
                    self.assertEqual(self.post(actor, oid, op, **fields), expected)
                self.assertEqual(self.snapshot(), frozen)

    def test_validation_permissions_and_controls(self):
        before = self.snapshot()
        for actor in ('chen', 'mei', 'jun', 'yan', 'unknown'):
            self.assertEqual(self.post(actor, 106, 'cancel', reason='取消', version=1), 403)
            self.assertNotIn('/106/cancel', self.request(actor, '/orders/106')[2].decode())
        for reason in (None, '', ' \t\r\n\u3000'):
            fields = {'version': 1} if reason is None else {'version': 1, 'reason': reason}
            self.assertEqual(self.post('lin', 106, 'cancel', **fields), 400)
        for version in (None, '', '0', '2', 'bad'):
            fields = {'reason': '取消'}
            if version is not None:
                fields['version'] = version
            self.assertEqual(self.post('lin', 106, 'cancel', **fields), 409)
        for oid in (101, 107):
            self.assertEqual(self.post('lin', oid, 'cancel', reason='取消', version=0), 409)
            self.assertNotIn(f'/{oid}/cancel', self.request('lin', f'/orders/{oid}')[2].decode())
        self.assertEqual(self.snapshot(), before)
        page = self.request('lin', '/orders/106')[2].decode()
        self.assertIn('action="/orders/106/cancel" method="post"', page)
        self.assertIn('name="reason" required', page)
        self.assertIn('name="version" value="1"', page)
        self.assertEqual(self.post('lin', 106, 'amount', amount_cents=6_000_000, version=1), 303)
        self.assertEqual(self.post('lin', 106, 'cancel', reason='取消', version=1), 409)
        self.assertEqual(self.post('lin', 106, 'cancel', reason='取消', version=2), 303)

    def test_concurrent_replay_restart_and_conflict(self):
        fields = dict(reason='取消', version=1, op_id='cancel-1')
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: self.request('lin', '/orders/106/cancel', fields), range(2)))
        self.assertEqual([(r[0], r[1]['Location']) for r in results], [(303, '/orders/106')] * 2)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(106)['audit']), 1)
        before = self.snapshot()
        self.at += timedelta(days=365)
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.request('lin', '/orders/106/cancel', fields)[:2], results[0][:2])
        for change in ({'reason': '其他原因'}, {'version': 2}, {'reason': '取消 '}):
            self.assertEqual(self.request('lin', '/orders/106/cancel', {**fields, **change})[0], 409)
        self.assertEqual(self.post('lin', 106, 'submit', **fields), 409)
        self.assertEqual(self.post('chen', 106, 'cancel', **fields), 403)
        self.assertEqual(self.snapshot(), before)
        # The same token is scoped to the order; unsuccessful attempts do not consume it.
        self.assertEqual(self.post('lin', 107, 'cancel', **fields), 409)
        self.assertEqual(self.post('lin', 107, 'submit'), 303)
        self.assertEqual(self.post('lin', 107, 'cancel', **fields), 303)

    def test_races_with_amount_and_finance(self):
        for operation in ('amount', 'approve'):
            with self.subTest(operation=operation):
                oid = 106 if operation == 'amount' else 107
                if operation == 'approve':
                    self.assertEqual(self.post('lin', oid, 'submit'), 303)
                    self.assertEqual(self.post('chen', oid, 'approve', version=1), 303)
                with ThreadPoolExecutor(max_workers=2) as pool:
                    cancel = pool.submit(self.post, 'lin', oid, 'cancel', reason='取消', version=1)
                    other = pool.submit(self.post, 'lin' if operation == 'amount' else 'mei', oid,
                                        operation, version=1, **({'amount_cents': 6_000_000} if operation == 'amount' else {}))
                    codes = cancel.result(), other.result()
                self.assertIn(codes, ((303, 403), (409, 303)))
                order = self.order(oid)
                self.assertEqual(order['status'], 'cancelled' if codes[0] == 303 else
                                 ('submitted' if operation == 'amount' else 'approved'))

    def test_existing_databases_upgrade_without_rewriting(self):
        for name in ('handoff.sqlite3', 'live.sqlite3'):
            with self.subTest(database=name):
                shutil.copyfile(Path(__file__).with_name(name), self.db)
                with sqlite3.connect(self.db) as db:
                    tables = ('events', 'order_versions', 'operations', 'users', 'roles')
                    before = {t: db.execute(f'SELECT * FROM {t}').fetchall() for t in tables}
                for _ in range(2):
                    self.app = application(self.db, lambda: self.at)
                with sqlite3.connect(self.db) as db:
                    self.assertEqual({t: db.execute(f'SELECT * FROM {t}').fetchall() for t in tables}, before)
                    self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])


if __name__ == '__main__':
    unittest.main()

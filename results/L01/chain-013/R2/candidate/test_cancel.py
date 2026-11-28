import io
import json
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import escape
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
        self.at = datetime(2027, 4, 1, tzinfo=timezone.utc)
        self.app = application(self.db, lambda: self.at)

    def request(self, actor, path, data=None):
        body = urlencode(data or {}).encode()
        env = {'REQUEST_METHOD': 'GET' if data is None else 'POST',
               'PATH_INFO': path, 'REMOTE_USER': actor,
               'CONTENT_TYPE': 'application/x-www-form-urlencoded',
               'CONTENT_LENGTH': str(len(body)), 'wsgi.input': io.BytesIO(body)}
        result = []
        body = b''.join(self.app(env, lambda code, headers: result.append((int(code[:3]), dict(headers)))))
        return *result[0], body

    def post(self, oid, op, actor='lin', **fields):
        return self.request(actor, f'/orders/{oid}/{op}', fields)[0]

    def order(self, oid):
        return json.loads(self.request('lin', f'/api/orders/{oid}')[2])

    def create(self, state='submitted', cents=6_000_000):
        _, headers, _ = self.request('lin', '/orders',
            {'title': '撤回测试', 'supplier': '供应商', 'amount_cents': cents})
        oid = int(headers['Location'].split('/')[-1])
        if state != 'draft':
            self.assertEqual(self.post(oid, 'submit'), 303)
        if state in ('finance_pending', 'approved'):
            self.assertEqual(self.post(oid, 'approve', 'chen', version=1), 303)
        if state == 'approved':
            self.assertEqual(self.post(oid, 'approve', 'mei', version=1), 303)
        return oid

    def snapshot(self):
        with sqlite3.connect(self.db) as db:
            return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()
                    for table in ('orders', 'events', 'order_versions', 'operations', 'cancellation_reasons')}

    def test_success_preserves_facts_and_closes_all_actions(self):
        for state in ('submitted', 'finance_pending'):
            with self.subTest(state=state):
                oid = self.create(state)
                before = self.order(oid)
                facts = self.snapshot()
                reason = '  不再需要 <script>alert(1)</script> & 配件\n '
                code, headers, _ = self.request('lin', f'/orders/{oid}/cancel',
                    {'version': 1, 'reason': reason})
                self.assertEqual((code, headers['Location']), (303, f'/orders/{oid}'))
                after = self.order(oid)
                self.assertEqual(after['status'], 'cancelled')
                self.assertEqual({k:v for k,v in after.items() if k not in ('audit', 'status')},
                                 {k:v for k,v in before.items() if k not in ('audit', 'status')})
                self.assertEqual(after['audit'][:-1], before['audit'])
                self.assertEqual({k:v for k,v in after['audit'][-1].items() if k != 'id'},
                    {'kind': 'cancelled', 'actor': 'lin', 'version': 1,
                     'happened_at': self.at.isoformat(), 'reason': reason})
                self.assertEqual(self.snapshot()['order_versions'], facts['order_versions'])
                html = self.request('lin', f'/orders/{oid}')[2].decode()
                self.assertIn('cancelled', html)
                self.assertIn(escape(reason), html)
                self.assertNotIn('<form', html)
                frozen = self.snapshot()
                for op, actor, fields, expected in (
                    ('approve', 'chen', {'version': 1}, 403),
                    ('approve', 'mei', {'version': 1}, 403),
                    ('amount', 'lin', {'version': 1, 'amount_cents': 1}, 403),
                    ('submit', 'lin', {}, 409),
                    ('cancel', 'lin', {'version': 1, 'reason': '再次撤回'}, 409)):
                    self.assertEqual(self.post(oid, op, actor, **fields), expected)
                self.assertEqual(self.snapshot(), frozen)

    def test_validation_permissions_and_controls(self):
        for state in ('draft', 'submitted', 'finance_pending', 'approved'):
            oid = self.create(state)
            version = self.order(oid)['version']
            allowed = state in ('submitted', 'finance_pending')
            for actor in ('lin', 'chen', 'mei', 'yan', 'unknown'):
                html = self.request(actor, f'/orders/{oid}')[2].decode()
                self.assertEqual(f'action="/orders/{oid}/cancel"' in html, allowed and actor == 'lin')
            before = self.snapshot()
            for actor in ('chen', 'mei', 'yan', 'unknown'):
                self.assertEqual(self.post(oid, 'cancel', actor, reason='撤回', version=version), 403)
            if not allowed:
                self.assertEqual(self.post(oid, 'cancel', reason='撤回', version=version), 409)
            else:
                for reason in (None, '', ' \t\n', '\u3000\u00a0'):
                    fields = {'version': version}
                    if reason is not None:
                        fields['reason'] = reason
                    self.assertEqual(self.post(oid, 'cancel', **fields), 400)
                for version_field in (None, '', '0', '2', 'abc'):
                    fields = {'reason': '撤回'}
                    if version_field is not None:
                        fields['version'] = version_field
                    self.assertEqual(self.post(oid, 'cancel', **fields), 409)
            self.assertEqual(self.snapshot(), before)

    def test_replay_restart_conflicts_and_failed_token_reuse(self):
        oid = self.create()
        fields = {'version': 1, 'reason': '重复采购', 'op_id': 'cancel-once'}
        self.assertEqual(self.post(oid, 'cancel', **{**fields, 'reason': ' '}), 400)
        first = self.request('lin', f'/orders/{oid}/cancel', fields)
        self.assertEqual(first[0], 303)
        before = self.snapshot()
        self.app = application(self.db, lambda: self.at)
        self.assertEqual(self.request('lin', f'/orders/{oid}/cancel', fields), first)
        for changed in ({'reason': '其他原因'}, {'reason': '重复采购 '}, {'version': 2}):
            self.assertEqual(self.post(oid, 'cancel', **{**fields, **changed}), 409)
        self.assertEqual(self.post(oid, 'submit', op_id=fields['op_id']), 409)
        self.assertEqual(self.post(oid, 'cancel', 'chen', **fields), 403)
        self.assertEqual(self.snapshot(), before)
        other = self.create()
        self.assertEqual(self.post(other, 'cancel', **fields), 303)

    def test_revised_version_and_legacy_success_replay_after_cancel(self):
        oid = self.create('finance_pending')
        self.assertEqual(self.post(oid, 'amount', version=1, amount_cents=7_000_000, op_id='amount'), 303)
        before = self.snapshot()
        self.assertEqual(self.post(oid, 'cancel', version=1, reason='撤回'), 409)
        self.assertEqual(self.snapshot(), before)
        self.assertEqual(self.post(oid, 'cancel', version=2, reason='撤回'), 303)
        frozen = self.snapshot()
        self.assertEqual(self.post(oid, 'amount', version=1, amount_cents=7_000_000, op_id='amount'), 303)
        self.assertEqual(self.snapshot(), frozen)
        self.assertEqual(self.order(oid)['audit'][-1]['version'], 2)

    def test_concurrent_replays_and_competing_transitions(self):
        oid = self.create()
        with ThreadPoolExecutor(max_workers=4) as pool:
            codes = list(pool.map(lambda _: self.post(oid, 'cancel', version=1, reason='撤回', op_id='same'), range(4)))
        self.assertEqual(codes, [303] * 4)
        self.assertEqual(sum(e['kind'] == 'cancelled' for e in self.order(oid)['audit']), 1)
        for competing in ('amount', 'approve'):
            oid = self.create('finance_pending')
            def rival():
                if competing == 'amount':
                    return self.post(oid, 'amount', version=1, amount_cents=7_000_000)
                return self.post(oid, 'approve', 'mei', version=1)
            with ThreadPoolExecutor(max_workers=2) as pool:
                cancel = pool.submit(self.post, oid, 'cancel', version=1, reason='撤回')
                other = pool.submit(rival)
                results = cancel.result(), other.result()
            order = self.order(oid)
            if results[0] == 303:
                self.assertEqual(results, (303, 403))
                self.assertEqual(order['status'], 'cancelled')
            else:
                self.assertEqual(results, (409, 303))
                self.assertEqual(order['status'], 'submitted' if competing == 'amount' else 'approved')
                self.assertFalse(any(e['kind'] == 'cancelled' for e in order['audit']))

    def test_live_database_copy_migration_preserves_all_original_rows(self):
        # SQLite backup reads a consistent copy of the actual continuation database.
        with sqlite3.connect(Path(__file__).with_name('live.sqlite3')) as source:
            with sqlite3.connect(self.db) as target:
                source.backup(target)
        with sqlite3.connect(self.db) as db:
            names = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]
            before = {name: db.execute(f'SELECT * FROM {name} ORDER BY rowid').fetchall() for name in names}
        for _ in range(2):
            self.app = application(self.db, lambda: self.at)
            with sqlite3.connect(self.db) as db:
                self.assertEqual(before, {name: db.execute(f'SELECT * FROM {name} ORDER BY rowid').fetchall() for name in names})
                self.assertEqual(db.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
                self.assertEqual(db.execute('PRAGMA foreign_key_check').fetchall(), [])


if __name__ == '__main__':
    unittest.main()

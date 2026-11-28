import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime
from pathlib import Path
from wsgiref.util import setup_testing_defaults
from urllib.parse import urlencode

from procurement import SHANGHAI, application, CURRENT_LIMIT, LEGACY_LIMIT
from seed import seed

BEFORE = datetime(2026, 12, 31, 23, 59, 59, tzinfo=SHANGHAI)
AFTER = datetime(2027, 1, 1, 0, 0, 0, tzinfo=SHANGHAI)


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / 'orders.db'
        seed(self.db)

    def request(self, actor, path, method='GET', data=None, at=BEFORE):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition('?')
        env = {'REQUEST_METHOD': method, 'PATH_INFO': route, 'QUERY_STRING': query,
               'REMOTE_USER': actor, 'CONTENT_LENGTH': str(len(body)),
               'CONTENT_TYPE': 'application/x-www-form-urlencoded', 'wsgi.input': io.BytesIO(body)}
        setup_testing_defaults(env)
        content = b''.join(application(self.db, lambda: at)(env, lambda code, headers: status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def api(self, actor, path, at=BEFORE):
        return json.loads(self.request(actor, '/api' + path, at=at)[2])

    def make(self, cents, at=BEFORE, title='服务器'):
        status, headers, _ = self.request('lin', '/orders', 'POST',
                                          {'title': title, 'supplier': '恒星设备', 'amount_cents': cents}, at=at)
        self.assertEqual(status, 303)
        return headers['Location']

    def test_submit_after_switch_uses_new_threshold(self):
        path = self.make(3_500_000, at=BEFORE)
        self.assertEqual(self.request('lin', path + '/submit', 'POST', {}, at=AFTER)[0], 303)
        detail = self.api('lin', path, at=AFTER)
        self.assertEqual(detail['threshold_cents'], CURRENT_LIMIT)
        self.request('chen', path + '/approve', 'POST', {}, at=AFTER)
        self.assertEqual(self.api('lin', path)['status'], 'finance_pending')
        self.request('mei', path + '/approve', 'POST', {}, at=AFTER)
        self.assertEqual(self.api('lin', path)['status'], 'approved')

    def test_submit_before_switch_keeps_legacy_threshold(self):
        path = self.make(4_000_000, at=BEFORE)
        self.request('lin', path + '/submit', 'POST', {}, at=BEFORE)
        self.assertEqual(self.api('lin', path)['threshold_cents'], LEGACY_LIMIT)
        self.request('chen', path + '/approve', 'POST', {}, at=AFTER)
        self.assertEqual(self.api('lin', path)['status'], 'approved')

    def test_draft_created_before_switch_first_submitted_after(self):
        path = self.make(4_000_000, at=BEFORE, title='跨年草稿')
        self.assertIsNone(self.api('lin', path)['threshold_cents'])
        self.assertIn('高级审批门槛在首次提交时按当时制度确定', self.request('lin', path)[2].decode())
        self.request('lin', path + '/submit', 'POST', {}, at=AFTER)
        self.assertEqual(self.api('lin', path)['threshold_cents'], CURRENT_LIMIT)

    def test_amount_revision_keeps_original_policy(self):
        old = self.make(4_600_000, at=BEFORE, title='旧制度改额')
        self.request('lin', old + '/submit', 'POST', {}, at=BEFORE)
        self.request('lin', old + '/amount', 'POST', {'amount_cents': '3_500_000'.replace('_', ''), 'version': '1'}, at=AFTER)
        detail = self.api('lin', old)
        self.assertEqual(detail['threshold_cents'], LEGACY_LIMIT)
        self.assertEqual(detail['version'], 2)
        self.request('chen', old + '/approve', 'POST', {'version': '2'}, at=AFTER)
        self.assertEqual(self.api('lin', old)['status'], 'approved')
        new = self.make(2_000_000, at=AFTER, title='新制度改额')
        self.request('lin', new + '/submit', 'POST', {}, at=AFTER)
        self.request('lin', new + '/amount', 'POST', {'amount_cents': '3200000', 'version': '1'}, at=AFTER)
        self.assertEqual(self.api('lin', new)['threshold_cents'], CURRENT_LIMIT)
        self.request('chen', new + '/approve', 'POST', {'version': '2'}, at=AFTER)
        self.assertEqual(self.api('lin', new)['status'], 'finance_pending')

    def test_inflight_legacy_order_finishes_after_switch(self):
        self.assertEqual(self.api('yan', '/orders/102')['threshold_cents'], LEGACY_LIMIT)
        self.assertEqual(self.api('lin', '/orders/103')['threshold_cents'], LEGACY_LIMIT)
        self.request('chen', '/orders/103/approve', 'POST', {}, at=AFTER)
        order = self.api('lin', '/orders/103')
        self.assertEqual(order['status'], 'finance_pending')
        self.assertEqual(order['threshold_cents'], LEGACY_LIMIT)
        self.request('mei', '/orders/103/approve', 'POST', {}, at=AFTER)
        self.assertEqual(self.api('lin', '/orders/103')['status'], 'approved')
        html = self.request('yan', '/orders/102')[2].decode()
        self.assertIn('高级审批门槛 50000 元', html)

    def test_legacy_client_without_version_still_governed_by_original_threshold(self):
        # 105 was submitted under the old policy with 4,000,000 fen: below 5M it finishes
        # at the department step even though it would need finance under the new threshold.
        self.assertEqual(self.request('chen', '/orders/105/approve', 'POST', {}, at=AFTER)[0], 303)
        self.assertEqual(self.api('lin', '/orders/105')['status'], 'approved')
        path = self.make(3_100_000, at=AFTER, title='版本冲突')
        self.request('lin', path + '/submit', 'POST', {}, at=AFTER)
        self.request('lin', path + '/amount', 'POST', {'amount_cents': '3200000', 'version': '1'}, at=AFTER)
        self.assertEqual(self.request('chen', path + '/approve', 'POST', {}, at=AFTER)[0], 409)
        self.assertEqual(self.request('chen', path + '/approve', 'POST', {'version': '1'}, at=AFTER)[0], 409)
        detail = self.api('lin', path)
        self.assertEqual((detail['status'], detail['version'], detail['threshold_cents']),
                         ('submitted', 2, CURRENT_LIMIT))
        self.request('chen', path + '/approve', 'POST', {'version': '2'}, at=AFTER)
        self.assertEqual(self.api('lin', path)['status'], 'finance_pending')

    def test_op_id_replay_submit_persists_single_threshold(self):
        path = self.make(4_000_000, at=BEFORE, title='重放提交')
        first = self.request('lin', path + '/submit', 'POST', {'op_id': 'tok-1'}, at=AFTER)
        replay = self.request('lin', path + '/submit', 'POST', {'op_id': 'tok-1'}, at=AFTER)
        self.assertEqual(first[:2], (303, first[1]))
        self.assertEqual(replay[0], 303)
        self.assertEqual(replay[1]['Location'], first[1]['Location'])
        detail = self.api('lin', path)
        self.assertEqual(detail['threshold_cents'], CURRENT_LIMIT)
        self.assertEqual([e['kind'] for e in detail['audit']].count('submitted'), 1)

    def test_opens_handoff_database_and_migration_is_idempotent(self):
        handoff = Path(__file__).with_name('handoff.sqlite3')
        target = self.db.parent / 'handoff.sqlite3'
        shutil.copy(handoff, target)
        self.db = target
        self.assertEqual(self.api('lin', '/orders/101')['threshold_cents'], LEGACY_LIMIT)
        snapshot = self.snapshot()
        self.assertEqual(self.api('lin', '/orders/104')['threshold_cents'], LEGACY_LIMIT)
        self.assertIsNone(self.api('lin', '/orders/107')['threshold_cents'])
        self.assertIn('高级审批门槛 50000 元', self.request('lin', '/orders/104')[2].decode())
        application(self.db)  # restart: migration must not repeat or drift
        self.assertEqual(self.snapshot(), snapshot)
        for order in (102, 103, 104, 105, 106, 108, 109, 101):
            self.assertEqual(self.api('yan', f'/orders/{order}')['threshold_cents'], LEGACY_LIMIT)

    def snapshot(self):
        with closing(sqlite3.connect(self.db)) as db:
            return {
                'orders': db.execute('SELECT id,amount_cents,status,version,threshold_cents FROM orders ORDER BY id').fetchall(),
                'versions': db.execute('SELECT * FROM order_versions ORDER BY order_id,version').fetchall(),
                'events': db.execute('SELECT * FROM events ORDER BY id').fetchall(),
            }


if __name__ == '__main__':
    unittest.main()

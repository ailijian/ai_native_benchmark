"""Regression tests for the 2027 threshold policy upgrade."""
import io
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime
from pathlib import Path
from seed import seed
import procurement
from procurement import application, SHANGHAI, migrate
from wsgiref.util import setup_testing_defaults
from urllib.parse import urlencode

PRE = datetime(2026, 12, 1, 9, 0, tzinfo=SHANGHAI)
PRE_EDGE = datetime(2026, 12, 31, 23, 59, 59, tzinfo=SHANGHAI)
EFFECTIVE = datetime(2027, 1, 1, 0, 0, 0, tzinfo=SHANGHAI)
POST = datetime(2027, 1, 2, 10, 0, tzinfo=SHANGHAI)


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / "orders.db"
        seed(self.db)

    def request(self, actor, path, method="GET", data=None, at=PRE):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition("?")
        env = {"REQUEST_METHOD": method, "PATH_INFO": route, "QUERY_STRING": query,
               "REMOTE_USER": actor, "CONTENT_LENGTH": str(len(body)),
               "CONTENT_TYPE": "application/x-www-form-urlencoded", "wsgi.input": io.BytesIO(body)}
        setup_testing_defaults(env)
        app = application(self.db, lambda: at)
        content = b"".join(app(env, lambda code, headers: status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def new_order(self, cents, at=PRE):
        _, headers, _ = self.request("lin", "/orders", "POST",
                                     {"title": "升级测试", "supplier": "测试供应商", "amount_cents": cents}, at=at)
        return headers["Location"]

    def detail(self, path, at=PRE):
        return json.loads(self.request("lin", "/api" + path, at=at)[2])

    def test_legacy_handoff_detail_keeps_old_threshold(self):
        for oid in (101, 103, 104, 105):
            self.assertEqual(self.detail(f"/orders/{oid}")["threshold_cents"], 5_000_000)
        html = self.request("yan", "/orders/103", at=POST)[2].decode()
        self.assertIn("高级审批门槛 50000 元", html)

    def test_migration_is_idempotent_and_preserves_history(self):
        with closing(sqlite3.connect(self.db)) as db:
            before_events = db.execute("SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id").fetchall()
            before_orders = db.execute("SELECT id,status,version,amount_cents FROM orders ORDER BY id").fetchall()
            application(self.db)  # first open migrates
            application(self.db)  # reopening must not re-apply or corrupt
            cols = [r[1] for r in db.execute("PRAGMA table_info(orders)")]
            self.assertEqual(cols.count("threshold_cents"), 1)
            self.assertEqual(db.execute("SELECT id,order_id,kind,actor,happened_at,version FROM events ORDER BY id").fetchall(), before_events)
            self.assertEqual(db.execute("SELECT id,status,version,amount_cents FROM orders ORDER BY id").fetchall(), before_orders)

    def test_draft_created_before_effective_locks_policy_at_submit(self):
        path = self.new_order(4_000_000, at=PRE)
        # before first submit the draft reports the currently effective policy
        self.assertEqual(self.detail(path, at=PRE)["threshold_cents"], 5_000_000)
        self.assertEqual(self.detail(path, at=POST)["threshold_cents"], 3_000_000)
        self.assertEqual(self.request("lin", path + "/submit", "POST", at=POST)[0], 303)
        order = self.detail(path, at=POST)
        self.assertEqual(order["threshold_cents"], 3_000_000)
        self.assertEqual(self.request("chen", path + "/approve", "POST", at=POST)[0], 303)
        order = self.detail(path, at=POST)
        self.assertEqual(order["status"], "finance_pending")  # 4 万 under the old policy would be done
        self.assertEqual(self.request("mei", path + "/approve", "POST", at=POST)[0], 303)
        self.assertEqual(self.detail(path, at=POST)["status"], "approved")

    def test_boundary_moment_submits_under_new_policy(self):
        path = self.new_order(3_000_000, at=PRE)
        self.assertEqual(self.request("lin", path + "/submit", "POST", at=EFFECTIVE)[0], 303)
        self.assertEqual(self.detail(path, at=EFFECTIVE)["threshold_cents"], 3_000_000)
        self.assertEqual(self.request("chen", path + "/approve", "POST", at=EFFECTIVE)[0], 303)
        self.assertEqual(self.detail(path, at=EFFECTIVE)["status"], "finance_pending")

    def test_cross_year_approval_keeps_submitted_policy(self):
        path = self.new_order(4_000_000, at=PRE)
        self.assertEqual(self.request("lin", path + "/submit", "POST", at=PRE_EDGE)[0], 303)
        self.assertEqual(self.detail(path, at=PRE_EDGE)["threshold_cents"], 5_000_000)
        self.assertEqual(self.request("chen", path + "/approve", "POST", at=POST)[0], 303)
        order = self.detail(path, at=POST)
        self.assertEqual(order["status"], "approved")
        self.assertEqual(order["threshold_cents"], 5_000_000)

    def test_amount_revision_keeps_locked_policy(self):
        path = self.new_order(6_000_000, at=PRE)
        self.request("lin", path + "/submit", "POST", at=PRE)
        self.request("chen", path + "/approve", "POST", at=PRE)
        self.assertEqual(self.detail(path, at=PRE)["status"], "finance_pending")
        self.assertEqual(self.request("lin", path + "/amount", "POST", {"amount_cents": 3_500_000, "version": "1"}, at=PRE)[0], 303)
        order = self.detail(path, at=PRE)
        self.assertEqual((order["status"], order["version"], order["threshold_cents"]), ("submitted", 2, 5_000_000))
        self.assertEqual(self.request("chen", path + "/approve", "POST", {"version": "2"}, at=POST)[0], 303)
        order = self.detail(path, at=POST)
        self.assertEqual(order["status"], "approved")  # 3.5 万 < locked 5 万 policy
        versions = self.order_versions()
        self.assertEqual(versions[int(order["id"])], [(0, 6_000_000), (1, 6_000_000), (2, 3_500_000)])

    def order_versions(self):
        with closing(sqlite3.connect(self.db)) as db:
            result = {}
            for oid, version, cents in db.execute("SELECT order_id,version,amount_cents FROM order_versions ORDER BY order_id,version"):
                result.setdefault(oid, []).append((version, cents))
            return result

    def test_op_id_replay_single_effect_across_upgrade(self):
        path = self.new_order(4_000_000, at=PRE)
        self.assertEqual(self.request("lin", path + "/submit", "POST", {"op_id": "t1"}, at=POST)[0], 303)
        status, headers, _ = self.request("lin", path + "/submit", "POST", {"op_id": "t1"}, at=POST)
        self.assertEqual((status, headers["Location"]), (303, path))
        order = self.detail(path, at=POST)
        self.assertEqual((order["status"], order["version"], order["threshold_cents"]), ("submitted", 1, 3_000_000))
        self.assertEqual([e["kind"] for e in order["audit"]].count("submitted"), 1)
        self.assertEqual(self.request("lin", path + "/amount", "POST",
                                      {"op_id": "t1", "amount_cents": "5000000", "version": "1"}, at=POST)[0], 409)
        self.assertEqual(self.detail(path, at=POST)["version"], 1)

if __name__ == "__main__":
    unittest.main()

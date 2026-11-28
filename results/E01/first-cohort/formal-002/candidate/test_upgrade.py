import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timezone, timedelta
from pathlib import Path
from seed import seed
from wsgiref.util import setup_testing_defaults
from urllib.parse import urlencode

from procurement import application, NEW_LIMIT, OLD_LIMIT

SHANGHAI = timezone(timedelta(hours=8))
BEFORE = datetime(2026, 12, 31, 10, 0, tzinfo=SHANGHAI)
AT_SWITCH = datetime(2027, 1, 1, 0, 0, tzinfo=SHANGHAI)
AFTER = datetime(2027, 1, 5, 9, 0, tzinfo=SHANGHAI)


class UpgradeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / "orders.db"
        seed(self.db)
        self.now = BEFORE

    def request(self, actor, path, method="GET", data=None):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition("?")
        env = {"REQUEST_METHOD":method, "PATH_INFO":route, "QUERY_STRING":query,
               "REMOTE_USER":actor, "CONTENT_LENGTH":str(len(body)),
               "CONTENT_TYPE":"application/x-www-form-urlencoded","wsgi.input":io.BytesIO(body)}
        setup_testing_defaults(env)
        content = b"".join(application(self.db, now=lambda:self.now)(env,lambda code, headers:status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def detail(self, oid):
        return json.loads(self.request("lin", f"/api/orders/{oid}")[2])

    def create(self, cents, actor="lin"):
        status, headers, _ = self.request(actor, "/orders", "POST",
            {"title":"升降台", "supplier":"库房供货站", "amount_cents":cents})
        self.assertEqual(status, 303)
        return headers["Location"]

    def test_handoff_orders_keep_old_threshold(self):
        for oid in (101, 102, 103, 104, 105, 108, 109):
            self.assertEqual(self.detail(oid)["threshold_cents"], OLD_LIMIT, oid)
        self.assertEqual(self.detail(107)["threshold_cents"], None)
        html = self.request("lin", "/orders/105")[2].decode()
        self.assertIn("高级审批门槛 50000 元", html)

    def test_migration_is_idempotent_on_handoff_database(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / "handoff.sqlite3"
        shutil.copy(Path(__file__).with_name("handoff.sqlite3"), self.db)
        for _ in range(2):
            self.assertEqual(self.detail(108)["threshold_cents"], OLD_LIMIT)
        self.assertEqual(self.request("mei", "/orders/108/approve", "POST", {"version":"1"})[0], 303)
        self.assertEqual(self.detail(108)["status"], "approved")
        with closing(sqlite3.connect(self.db)) as db:
            rows = db.execute("SELECT version,amount_cents FROM order_versions WHERE order_id=108 ORDER BY version").fetchall()
            columns = [r[1] for r in db.execute("PRAGMA table_info(orders)")]
        self.assertEqual(rows, [(0, 7000000), (1, 7000000)])
        self.assertEqual(columns.count("threshold_cents"), 1)

    def test_amount_revision_after_switch_keeps_first_policy(self):
        path = self.create(200000)
        self.assertEqual(self.request("lin", path+"/submit", "POST")[0], 303)
        self.assertEqual(json.loads(self.request("lin", "/api"+path)[2])["threshold_cents"], OLD_LIMIT)
        self.now = AFTER
        self.assertEqual(self.request("lin", path+"/amount", "POST", {"amount_cents":"4000000", "version":"1"})[0], 303)
        self.assertEqual(self.request("chen", path+"/approve", "POST", {"version":"2"})[0], 303)
        order = json.loads(self.request("lin", "/api"+path)[2])
        self.assertEqual(order["threshold_cents"], OLD_LIMIT)
        self.assertEqual(order["status"], "approved")

    def test_new_submission_applies_new_threshold_at_switch(self):
        self.now = AT_SWITCH
        path = self.create(3000000)
        self.assertEqual(self.request("lin", path+"/submit", "POST")[0], 303)
        self.assertEqual(json.loads(self.request("lin", "/api"+path)[2])["threshold_cents"], NEW_LIMIT)
        self.assertEqual(self.request("chen", path+"/approve", "POST", {"version":"1"})[0], 303)
        self.assertEqual(json.loads(self.request("lin", "/api"+path)[2])["status"], "finance_pending")
        self.assertEqual(self.request("mei", path+"/approve", "POST", {"version":"1"})[0], 303)
        self.assertEqual(json.loads(self.request("lin", "/api"+path)[2])["status"], "approved")

    def test_draft_created_before_switch_submits_under_new_policy(self):
        path = self.create(4000000)
        self.now = AFTER
        self.request("lin", path+"/submit", "POST")
        self.assertEqual(json.loads(self.request("lin", "/api"+path)[2])["threshold_cents"], NEW_LIMIT)
        self.assertEqual(self.request("chen", path+"/approve", "POST", {"version":"1"})[0], 303)
        self.assertEqual(json.loads(self.request("lin", "/api"+path)[2])["status"], "finance_pending")

    def test_legacy_client_versionless_approve_still_bounded(self):
        self.now = AFTER
        self.assertEqual(self.request("chen", "/orders/105/approve", "POST")[0], 303)
        self.assertEqual(self.detail(105)["status"], "approved")
        path = self.create(200000)
        self.request("lin", path+"/submit", "POST")
        self.request("lin", path+"/amount", "POST", {"amount_cents":"150000"})
        oid = int(path.rsplit("/",1)[1])
        before = self.detail(oid)
        self.assertEqual(self.request("chen", path+"/approve", "POST")[0], 409)
        self.assertEqual(self.detail(oid), before)
        self.assertEqual(self.request("chen", path+"/approve", "POST", {"version":"2"})[0], 303)


if __name__ == "__main__":
    unittest.main()

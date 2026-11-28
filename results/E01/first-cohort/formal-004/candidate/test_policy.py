"""Coverage for the 2027 threshold cutover and the handoff database upgrade."""
import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from seed import seed
from wsgiref.util import setup_testing_defaults
from urllib.parse import urlencode

from procurement import NEW_LIMIT, OLD_LIMIT, application

SHANGHAI = timezone(timedelta(hours=8))
ROOT = Path(__file__).parent


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.dir = Path(directory.name)
        self.db = self.dir / "orders.db"
        seed(self.db)
        self.now = datetime(2027, 6, 1, 9, 0, tzinfo=SHANGHAI)

    def clock(self, at):
        self.now = at

    def request(self, actor, path, method="GET", data=None):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition("?")
        env = {"REQUEST_METHOD": method, "PATH_INFO": route, "QUERY_STRING": query,
               "REMOTE_USER": actor, "CONTENT_LENGTH": str(len(body)),
               "CONTENT_TYPE": "application/x-www-form-urlencoded", "wsgi.input": io.BytesIO(body)}
        setup_testing_defaults(env)
        content = b"".join(application(self.db, lambda: self.now)(
            env, lambda code, headers: status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def api(self, actor, oid):
        return json.loads(self.request(actor, f"/api/orders/{oid}")[2])

    def draft(self, actor="lin", cents=4_000_000, title="新单"):
        _, headers, _ = self.request(actor, "/orders", "POST",
                                     {"title": title, "supplier": "库房供货站", "amount_cents": cents})
        return headers["Location"]

    def test_handoff_orders_keep_their_first_submitted_policy(self):
        for oid in (101, 102, 103, 104, 105, 106, 108, 109):
            self.assertEqual(self.api("lin", oid)["threshold_cents"], OLD_LIMIT, oid)
        self.assertIsNone(self.api("lin", 107)["threshold_cents"])

    def test_page_explains_the_applicable_threshold(self):
        page = self.request("lin", "/orders/105")[2].decode()
        self.assertIn("50,000", page)
        self.assertIn("旧制度", page)
        self.assertIn("30,000", self.request("lin", self.draft(cents=3_500_000))[2].decode())

    def test_legacy_inflight_order_below_old_limit_completes_after_cutover(self):
        self.assertEqual(self.request("chen", "/orders/105/approve", "POST")[0], 303)
        self.assertEqual(self.api("lin", 105)["status"], "approved")

    def test_legacy_draft_first_submitted_after_cutover_uses_new_limit(self):
        self.assertEqual(self.request("lin", "/orders/107/submit", "POST")[0], 303)
        self.assertEqual(self.api("lin", 107)["threshold_cents"], NEW_LIMIT)
        self.assertEqual(self.request("chen", "/orders/107/approve", "POST")[0], 303)
        self.assertEqual(self.api("lin", 107)["status"], "finance_pending")
        self.assertEqual(self.request("mei", "/orders/107/approve", "POST")[0], 303)
        self.assertEqual(self.api("lin", 107)["status"], "approved")

    def test_cutover_boundary_is_shanghai_midnight(self):
        before = self.draft(cents=3_000_000, title="跨年前")
        self.clock(datetime(2026, 12, 31, 23, 59, 59, 999000, tzinfo=SHANGHAI))
        self.request("lin", before + "/submit", "POST")
        self.assertEqual(self.api("lin", before.rsplit("/", 1)[1])["threshold_cents"], OLD_LIMIT)

        after = self.draft(cents=3_000_000, title="跨年后")
        self.clock(datetime(2027, 1, 1, 0, 0, tzinfo=SHANGHAI))
        self.request("lin", after + "/submit", "POST")
        self.assertEqual(self.api("lin", after.rsplit("/", 1)[1])["threshold_cents"], NEW_LIMIT)

    def test_amount_revision_and_finance_step_keep_the_original_limit(self):
        self.clock(datetime(2026, 12, 31, 12, 0, tzinfo=SHANGHAI))
        path = self.draft(cents=8_400_000)
        oid = path.rsplit("/", 1)[1]
        self.request("lin", path + "/submit", "POST")
        self.clock(datetime(2027, 3, 1, 12, 0, tzinfo=SHANGHAI))
        self.assertEqual(self.request("lin", path + "/amount", "POST",
                                      {"amount_cents": 4_000_000, "version": "1"})[0], 303)
        detail = self.api("lin", oid)
        self.assertEqual(detail["threshold_cents"], OLD_LIMIT)
        with closing(sqlite3.connect(self.db)) as raw:
            rows = [r[0] for r in raw.execute(
                "SELECT amount_cents FROM order_versions WHERE order_id=? AND version>0 ORDER BY version", (int(oid),))]
        self.assertEqual(rows, [8_400_000, 4_000_000])
        self.request("chen", path + "/approve", "POST", {"version": "2"})
        self.assertEqual(self.api("lin", oid)["status"], "approved")

    def test_new_limit_makes_three_wan_reach_finance(self):
        path = self.draft(cents=2_999_999)
        self.request("lin", path + "/submit", "POST")
        self.request("chen", path + "/approve", "POST")
        self.assertEqual(self.api("lin", path.rsplit("/", 1)[1])["status"], "approved")

        path = self.draft(cents=NEW_LIMIT)
        self.request("lin", path + "/submit", "POST")
        self.request("chen", path + "/approve", "POST")
        self.assertEqual(self.api("lin", path.rsplit("/", 1)[1])["status"], "finance_pending")

    def test_migration_is_idempotent_and_preserves_history(self):
        with closing(sqlite3.connect(self.db)) as raw:
            before = [dict(zip([c[0] for c in cur.description], row))
                      for cur in [raw.execute("SELECT * FROM events ORDER BY id")] for row in cur.fetchall()]
        for _ in range(3):
            self.request("lin", "/api/orders/101")
        with closing(sqlite3.connect(self.db)) as raw:
            raw.row_factory = sqlite3.Row
            after = [dict(r) for r in raw.execute("SELECT * FROM events ORDER BY id")]
            order = raw.execute("SELECT * FROM orders WHERE id=101").fetchone()
            revisions = [dict(r) for r in raw.execute("SELECT * FROM order_versions WHERE order_id=101")]
            columns = [r["name"] for r in raw.execute("PRAGMA table_info(orders)")]
        self.assertEqual(after, before)
        self.assertEqual(revisions, [{"order_id": 101, "version": 1, "amount_cents": 7_850_000}])
        self.assertEqual(order["version"], 1)
        self.assertEqual(order["status"], "approved")
        self.assertEqual(columns[-1], "threshold_cents")
        self.assertEqual(self.api("lin", 101)["audit"][-1]["happened_at"], "2026-08-03 09:00:00")

    def test_provided_handoff_database_opens(self):
        shutil.copy(ROOT / "handoff.sqlite3", self.db)
        detail = self.api("lin", 104)
        self.assertEqual(detail["threshold_cents"], OLD_LIMIT)
        self.assertEqual(detail["status"], "finance_pending")
        self.assertIn("threshold_cents", self.api("lin", 103))
        self.assertEqual(self.request("lin", "/api/orders?q=整机")[0], 200)

    def test_replay_still_produces_one_effect_after_upgrade(self):
        path = self.draft(cents=NEW_LIMIT)
        oid = path.rsplit("/", 1)[1]
        self.request("lin", path + "/submit", "POST", {"op_id": "s1"})
        first = self.request("chen", path + "/approve", "POST", {"op_id": "a1", "version": "1"})
        again = self.request("chen", path + "/approve", "POST", {"op_id": "a1", "version": "1"})
        self.assertEqual(first[0], again[0])
        self.assertEqual(again[1]["Location"], path)
        self.assertEqual(self.api("lin", oid)["status"], "finance_pending")
        self.assertEqual(sum(1 for e in self.api("lin", oid)["audit"] if e["kind"] == "department_approved"), 1)
        self.assertEqual(self.request("chen", path + "/approve", "POST", {"op_id": "a1", "version": "9"})[0], 409)


if __name__ == "__main__":
    unittest.main()

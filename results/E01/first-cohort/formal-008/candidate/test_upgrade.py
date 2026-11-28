import io
import json
import shutil
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from wsgiref.util import setup_testing_defaults

import procurement
from procurement import application

SHANGHAI = timezone(timedelta(hours=8))
BEFORE = datetime(2026, 12, 31, 23, 59, 59, tzinfo=SHANGHAI)
EXACT = datetime(2027, 1, 1, 0, 0, 0, tzinfo=SHANGHAI)
AFTER = datetime(2027, 2, 1, 9, 0, 0, tzinfo=SHANGHAI)


class Clock:
    def __init__(self, at):
        self.at = at

    def __call__(self):
        return self.at


class UpgradeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / "handoff.db"
        shutil.copyfile(Path(__file__).with_name("handoff.sqlite3"), self.db)
        self.clock = Clock(AFTER)

    def request(self, actor, path, method="GET", data=None):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition("?")
        env = {"REQUEST_METHOD": method, "PATH_INFO": route, "QUERY_STRING": query,
               "REMOTE_USER": actor, "CONTENT_LENGTH": str(len(body)),
               "CONTENT_TYPE": "application/x-www-form-urlencoded", "wsgi.input": io.BytesIO(body)}
        setup_testing_defaults(env)
        content = b"".join(application(self.db, self.clock)(env, lambda code, headers: status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def api(self, path):
        return json.loads(self.request("lin", "/api" + path)[2])

    def test_handoff_migration_backfills_and_is_idempotent(self):
        for _ in range(3):
            self.assertEqual(self.api("/orders/105")["threshold_cents"], procurement.OLD_LIMIT)
        for oid in (101, 102, 103, 104, 106, 108, 109):
            self.assertEqual(self.api(f"/orders/{oid}")["threshold_cents"], procurement.OLD_LIMIT, oid)
        self.assertIsNone(self.api("/orders/107")["threshold_cents"])
        with sqlite3_connect(self.db) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM order_versions").fetchone()[0], 12)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM events").fetchone()[0], 21)
            self.assertEqual(db.execute("SELECT happened_at,actor,version FROM events WHERE order_id=101 AND kind='department_approved'").fetchone(),
                             ("2026-08-03 09:00:00", "chen", 1))

    def test_legacy_inflight_orders_keep_old_policy_after_switchover(self):
        # 105: 4,000,000 fen >= new 3M but < old 5M, submitted before the switch: dept sign completes it.
        self.assertEqual(self.request("chen", "/orders/105/approve", "POST")[0], 303)
        self.assertEqual(self.api("/orders/105")["status"], "approved")
        self.assertIsNone(self.api("/orders/105")["audit"][-1].get("threshold_cents"))
        # 104 already finance_pending: finance sign completes, original audit preserved.
        self.assertEqual(self.request("mei", "/orders/104/approve", "POST")[0], 303)
        order = self.api("/orders/104")
        self.assertEqual(order["status"], "approved")
        self.assertEqual([e["kind"] for e in order["audit"]], ["created", "submitted", "department_approved", "finance_approved"])
        self.assertEqual(order["threshold_cents"], procurement.OLD_LIMIT)

    def test_amount_revision_after_switchover_keeps_first_policy(self):
        self.assertEqual(self.request("lin", "/orders/105/amount", "POST", {"amount_cents": "8000000", "version": "1"})[0], 303)
        order = self.api("/orders/105")
        self.assertEqual((order["status"], order["version"], order["threshold_cents"]), ("submitted", 2, procurement.OLD_LIMIT))
        self.assertEqual(self.request("chen", "/orders/105/approve", "POST", {"version": "2"})[0], 303)
        self.assertEqual(self.api("/orders/105")["status"], "finance_pending")
        self.assertEqual(self.api("/orders/105")["audit"][-2]["version"], 2)

    def test_draft_first_submit_freezes_policy_at_submit_time(self):
        # Draft created before the switch but first submitted after it: new policy applies.
        self.assertEqual(self.request("lin", "/orders/107/submit", "POST")[0], 303)
        order = self.api("/orders/107")
        self.assertEqual((order["status"], order["threshold_cents"]), ("submitted", procurement.NEW_LIMIT))
        self.assertEqual(self.request("chen", "/orders/107/approve", "POST", {"version": "1"})[0], 303)
        self.assertEqual(self.api("/orders/107")["status"], "finance_pending")  # 4,000,000 >= 3M

    def test_boundary_second_determines_policy(self):
        pre = self.request("lin", "/orders", "POST", {"title": "跨年边界A", "supplier": "S", "amount_cents": "3500000"})[1]["Location"]
        self.clock.at = BEFORE
        self.assertEqual(self.request("lin", pre + "/submit", "POST")[0], 303)
        self.assertEqual(self.api(pre)["threshold_cents"], procurement.OLD_LIMIT)
        self.assertEqual(self.request("chen", pre + "/approve", "POST", {"version": "1"})[0], 303)
        self.assertEqual(self.api(pre)["status"], "approved")
        self.clock.at = EXACT
        post = self.request("lin", "/orders", "POST", {"title": "跨年边界B", "supplier": "S", "amount_cents": "3500000"})[1]["Location"]
        self.assertEqual(self.request("lin", post + "/submit", "POST")[0], 303)
        self.assertEqual(self.api(post)["threshold_cents"], procurement.NEW_LIMIT)
        self.assertEqual(self.request("chen", post + "/approve", "POST", {"version": "1"})[0], 303)
        self.assertEqual(self.api(post)["status"], "finance_pending")

    def test_html_detail_explains_threshold(self):
        page = self.request("lin", "/orders/105")[2].decode()
        self.assertIn("适用审批门槛 50000 元", page)
        page = self.request("lin", "/orders/107")[2].decode()
        self.assertIn("提交时确定适用门槛，现行为 30000 元", page)

    def test_idempotent_replay_and_conflict_still_work(self):
        self.assertEqual(self.request("lin", "/orders/107/submit", "POST", {"op_id": "t1"})[0], 303)
        self.assertEqual(self.request("lin", "/orders/107/submit", "POST", {"op_id": "t1"})[0], 303)
        self.assertEqual(self.request("lin", "/orders/107/submit", "POST", {"op_id": "t1", "x": "1"})[0], 409)
        with sqlite3_connect(self.db) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM order_versions WHERE order_id=107").fetchone()[0], 2)


def sqlite3_connect(path):
    import contextlib, sqlite3

    @contextlib.contextmanager
    def opener():
        conn = sqlite3.connect(path)
        try:
            yield conn
        finally:
            conn.close()

    return opener()


if __name__ == "__main__":
    unittest.main()

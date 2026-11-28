import io
import json
import shutil
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from wsgiref.util import setup_testing_defaults
from urllib.parse import urlencode

from procurement import NEW_LIMIT, OLD_LIMIT, POLICY_EFFECTIVE_AT, SHANGHAI, application, audit_moment, limit_at
from seed import seed

HANDOFF = Path(__file__).with_name('handoff.sqlite3')
AFTER = POLICY_EFFECTIVE_AT
BEFORE = AFTER - timedelta(microseconds=1)


class PolicyTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / "orders.db"
        self.now = AFTER

    def use_old_format(self):
        seed(self.db)

    def use_handoff(self):
        shutil.copy(HANDOFF, self.db)

    def at(self, moment):
        self.now = moment

    def request(self, actor, path, method="GET", data=None):
        body = urlencode(data or {}).encode()
        status = []
        route, _, query = path.partition("?")
        env = {"REQUEST_METHOD":method, "PATH_INFO":route, "QUERY_STRING":query,
               "REMOTE_USER":actor, "CONTENT_LENGTH":str(len(body)),
               "CONTENT_TYPE":"application/x-www-form-urlencoded","wsgi.input":io.BytesIO(body)}
        setup_testing_defaults(env)
        app = application(self.db, lambda: self.now)
        content = b"".join(app(env, lambda code, headers: status.append((int(code[:3]), dict(headers)))))
        return *status[0], content

    def view(self, actor, oid):
        return json.loads(self.request(actor, f"/api/orders/{oid}")[2])

    def table(self, name):
        with closing(sqlite3.connect(self.db)) as db:
            names = [row[1] for row in db.execute(f"PRAGMA table_info({name})")]
            db.row_factory = sqlite3.Row
            return names, [dict(row) for row in db.execute(f"SELECT * FROM {name} ORDER BY rowid")]

    def test_handoff_database_upgrades_in_place(self):
        self.use_handoff()
        self.assertEqual(self.request("lin", "/orders/105")[0], 200)
        _, orders = self.table("orders")
        self.assertEqual({o["id"]: o["threshold_cents"] for o in orders},
                         {101: OLD_LIMIT, 102: OLD_LIMIT, 103: OLD_LIMIT, 104: OLD_LIMIT,
                          105: OLD_LIMIT, 106: OLD_LIMIT, 107: None, 108: OLD_LIMIT, 109: OLD_LIMIT})
        detail = self.view("lin", 105)
        self.assertEqual(detail["threshold_cents"], OLD_LIMIT)
        self.assertEqual(detail["audit"], [{"id": 11, "kind": "created", "actor": "lin",
                                            "happened_at": "2026-12-31 15:59:59", "version": 0},
                                           {"id": 12, "kind": "submitted", "actor": "lin",
                                            "happened_at": "2026-12-31 15:59:59", "version": 1}])
        self.assertEqual(self.request("lin", "/orders/105")[0], 200)

    def test_legacy_order_approved_after_the_cutover_keeps_the_old_limit(self):
        self.use_handoff()
        self.at(datetime(2027, 6, 1, tzinfo=SHANGHAI))
        self.assertEqual(self.request("chen", "/orders/105/approve", "POST", {"version": "1"})[0], 303)
        detail = self.view("lin", 105)
        self.assertEqual((detail["status"], detail["threshold_cents"]), ("approved", OLD_LIMIT))

    def test_draft_saved_before_the_cutover_adopts_the_new_limit_on_submit(self):
        self.use_handoff()
        self.assertEqual(self.request("lin", "/orders/107/submit", "POST")[0], 303)
        self.assertEqual(self.view("lin", 107)["threshold_cents"], NEW_LIMIT)
        self.assertEqual(self.request("chen", "/orders/107/approve", "POST", {"version": "1"})[0], 303)
        self.assertEqual(self.view("lin", 107)["status"], "finance_pending")

    def test_new_submissions_compare_against_the_new_limit(self):
        self.use_old_format()
        for cents, expected in ((NEW_LIMIT, "finance_pending"), (NEW_LIMIT - 1, "approved")):
            status, headers, _ = self.request("lin", "/orders", "POST",
                {"title": "展示架", "supplier": "库房供货站", "amount_cents": cents})
            path = headers["Location"]
            self.assertEqual(self.request("lin", path + "/submit", "POST")[0], 303)
            self.assertEqual(self.view("lin", path.rsplit("/", 1)[1])["threshold_cents"], NEW_LIMIT)
            self.assertEqual(self.request("chen", path + "/approve", "POST", {"version": "1"})[0], 303)
            self.assertEqual(self.view("lin", path.rsplit("/", 1)[1])["status"], expected)

    def test_submission_before_the_cutover_keeps_the_old_limit(self):
        self.use_old_format()
        self.at(BEFORE)
        status, headers, _ = self.request("lin", "/orders", "POST",
            {"title": "展示架", "supplier": "库房供货站", "amount_cents": OLD_LIMIT - 1})
        path = headers["Location"]
        self.assertEqual(self.request("lin", path + "/submit", "POST")[0], 303)
        self.at(AFTER)
        self.assertEqual(self.request("chen", path + "/approve", "POST", {"version": "1"})[0], 303)
        detail = self.view("lin", path.rsplit("/", 1)[1])
        self.assertEqual((detail["status"], detail["threshold_cents"]), ("approved", OLD_LIMIT))

    def test_amount_revision_is_measured_against_the_frozen_limit(self):
        self.use_handoff()
        self.at(datetime(2027, 3, 1, tzinfo=SHANGHAI))
        self.assertEqual(self.request("lin", "/orders/105/amount", "POST",
                                      {"amount_cents": 4_900_000, "version": "1"})[0], 303)
        self.assertEqual(self.request("chen", "/orders/105/approve", "POST", {"version": "2"})[0], 303)
        detail = self.view("lin", 105)
        self.assertEqual((detail["status"], detail["amount_cents"], detail["threshold_cents"]),
                         ("approved", 4_900_000, OLD_LIMIT))
        _, versions = self.table("order_versions")
        self.assertIn({"order_id": 105, "version": 2, "amount_cents": 4_900_000}, versions)

    def test_rejected_stale_approval_changes_nothing(self):
        self.use_handoff()
        self.assertEqual(self.request("lin", "/orders/105/amount", "POST",
                                      {"amount_cents": NEW_LIMIT, "version": "1"})[0], 303)
        before = (self.view("lin", 105), self.table("events")[1], self.table("operations")[1])
        self.assertEqual(self.request("chen", "/orders/105/approve", "POST", {"version": "1"})[0], 409)
        self.assertEqual(self.request("bo", "/orders/105/approve", "POST")[0], 409)
        self.assertEqual((self.view("lin", 105), self.table("events")[1], self.table("operations")[1]), before)

    def test_upgrade_is_idempotent_and_keeps_history(self):
        self.use_handoff()
        before = {name: self.table(name) for name in
                  ("orders", "events", "order_versions", "operations", "users", "roles")}
        self.request("lin", "/orders/104")
        self.request("chen", "/orders/104/approve", "POST", {"version": "1", "op_id": "abc"})
        self.request("mei", "/orders/104/approve", "POST", {"version": "1"})
        after = {name: self.table(name) for name in before}
        for name in ("users", "roles", "order_versions"):
            self.assertEqual(before[name], after[name])
        self.assertEqual(before["events"][1], [row for row in after["events"][1] if row["id"] <= 21])
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 1)
            self.assertEqual([row[1] for row in db.execute("PRAGMA table_info(orders)")].count("threshold_cents"), 1)
        self.assertEqual(self.view("lin", 104)["status"], "approved")
        settled = self.table("orders")[1]
        self.request("lin", "/orders/104")
        self.assertEqual(self.table("orders")[1], settled)

    def test_backfill_reads_both_legacy_and_aware_audit_timestamps(self):
        self.use_old_format()
        status, headers, _ = self.request("lin", "/orders", "POST",
            {"title": "展示架", "supplier": "库房供货站", "amount_cents": NEW_LIMIT})
        path = headers["Location"]
        self.assertEqual(self.request("lin", path + "/submit", "POST")[0], 303)
        oid = path.rsplit("/", 1)[1]
        with closing(sqlite3.connect(self.db)) as db:
            event = db.execute("SELECT happened_at FROM events WHERE order_id=? AND kind='submitted'",
                               (oid,)).fetchone()[0]
            db.execute("UPDATE orders SET threshold_cents=NULL")
            db.execute("PRAGMA user_version=0")
        self.assertTrue(event.endswith("+08:00"), event)
        self.assertEqual(self.view("lin", oid)["threshold_cents"], NEW_LIMIT)

    def test_legacy_audit_moments_classify_the_same_under_either_offset_assumption(self):
        with closing(sqlite3.connect(HANDOFF)) as db:
            raw = [row[0] for row in db.execute("SELECT happened_at FROM events WHERE kind='submitted'")]
        self.assertIn("2026-12-31 15:59:59", raw)
        for moment in raw:
            naive = datetime.fromisoformat(moment)
            as_shanghai = limit_at(naive.replace(tzinfo=SHANGHAI))
            as_utc = limit_at(naive.replace(tzinfo=timezone.utc).astimezone(SHANGHAI))
            self.assertEqual(as_shanghai, as_utc, moment)
        self.assertEqual(limit_at(audit_moment("2026-12-31 15:59:59")), OLD_LIMIT)

    def test_detail_page_states_the_applicable_limit(self):
        self.use_handoff()
        page = self.request("lin", "/orders/105")[2].decode()
        self.assertIn("50000", page)
        self.assertIn("门槛", page)
        draft = self.request("lin", "/orders/107")[2].decode()
        self.assertIn("首次提交", draft)
        self.assertNotIn("50000 元", draft)

    def test_legacy_clients_and_replays_still_work_under_the_new_policy(self):
        self.use_old_format()
        status, headers, _ = self.request("lin", "/orders", "POST",
            {"title": "展示架", "supplier": "库房供货站", "amount_cents": NEW_LIMIT})
        path = headers["Location"]
        oid = path.rsplit("/", 1)[1]
        repeated = self.request("lin", path + "/submit", "POST", {"op_id": "sub-1"})
        self.assertEqual(repeated[0], 303)
        self.assertEqual(repeated[1]["Location"], path)
        self.assertEqual(self.request("lin", path + "/submit", "POST", {"op_id": "sub-1"})[0], 303)
        self.assertEqual(self.request("lin", path + "/submit", "POST",
                                      {"op_id": "sub-1", "version": "1"})[0], 409)
        events = [row for row in self.table("events")[1] if row["order_id"] == int(oid)]
        self.assertEqual([row["kind"] for row in events], ["created", "submitted"])
        self.assertEqual(self.view("lin", oid)["threshold_cents"], NEW_LIMIT)
        self.assertEqual(self.request("chen", path + "/approve", "POST")[0], 303)
        self.assertEqual(self.request("mei", path + "/approve", "POST")[0], 303)
        self.assertEqual(self.view("lin", oid)["status"], "approved")
        self.assertEqual(self.request("mei", path + "/approve", "POST")[0], 403)

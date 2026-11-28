import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from evaluate_v11 import evaluate_once, identity, validate_score


class CheckpointTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.job = {"alias": "opaque", "image_sha256": "img", "purpose": "primary", "repeat": 0}
        self.judge = {"model": "fixture", "effort": "medium"}
        self.receipt = {"status": "scored", "score": {
            "alias": "opaque", "scores": [10]*5, "task_score": 30, "design_score": 20,
            "total": 50, "theme": "uncertain", "theme_evidence": "unclear contact",
            "facts": {"bird": "present", "bicycle": "present", "complete_wheels": 2,
                      "foot_pedal": "uncertain", "wing_handle": "uncertain"},
            "evidence": ["visible"]*5, "uncertainty": "occluded"}}

    def call(self, submit, recover):
        return evaluate_once(self.tmp.name, self.job, "v11", self.judge, submit, recover)

    def test_resume_after_receipt_before_checkpoint(self):
        durable = {}
        def interrupted(key):
            durable[key] = self.receipt
            raise InterruptedError()
        with self.assertRaises(InterruptedError):
            self.call(interrupted, durable.get)
        def no_second_call(key):
            self.fail("duplicate model submission")
        self.assertEqual(self.call(no_second_call, durable.get)["status"], "scored")
        self.assertEqual(self.call(no_second_call, durable.get)["score"], self.receipt["score"])
        self.assertEqual(len(durable), 1)

    def test_uncertain_attempt_and_concurrent_execution(self):
        calls = []
        def submit(key):
            calls.append(key)
            return {"status": "service_denied"}
        with ThreadPoolExecutor(4) as pool:
            result = list(pool.map(lambda _: self.call(submit, lambda k: None), range(4)))
        self.assertEqual(len(calls), 1)
        self.assertEqual([r["status"] for r in result], ["service_denied"]*4)
        self.job["repeat"] = 1
        with self.assertRaises(InterruptedError):
            self.call(lambda k: (_ for _ in ()).throw(InterruptedError()), lambda k: None)
        self.assertEqual(self.call(submit, lambda k: None)["status"], "in_progress")
        self.assertEqual(len(calls), 1)

    def test_cached_identity_and_score_are_checked_before_reuse(self):
        row = self.call(lambda key: self.receipt, lambda key: None)
        path = Path(self.tmp.name)/(row["key"]+".json")
        for change in ({"protocol": "other"}, {"score": dict(row["score"], total=55)},
                       {"status": "unknown"}):
            path.write_text(json.dumps(dict(row, **change)))
            with self.assertRaises(ValueError):
                self.call(lambda key: self.fail("duplicate"), lambda key: self.fail("recovery"))

    def test_identity_and_arithmetic(self):
        key = identity(self.job, "v11", self.judge)
        for job, version, model in [(dict(self.job, repeat=1), "v11", self.judge),
                                    (dict(self.job, image_sha256="other"), "v11", self.judge),
                                    (self.job, "v10", self.judge), (self.job, "v11", {"model":"other"})]:
            self.assertNotEqual(key, identity(job, version, model))
        for change in [{"alias":"other"}, {"total":55}, {"task_score":20}, {"scores":[True]*5}]:
            with self.assertRaises(ValueError):
                validate_score(dict(self.receipt["score"], **change), "opaque")

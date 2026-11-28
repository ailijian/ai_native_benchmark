import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from evaluate_v11 import evaluate_once
from oracle import expected
from ratings import validate, normalize, DIMENSIONS

class LedgerCalibrationTests(unittest.TestCase):
    def test_exact_fixture_and_edit(self):
        s=expected();nov='2026-11'
        self.assertEqual(s['initial'][nov]['total'],135390)
        self.assertEqual(s['added'][nov]['total'],137737)
        self.assertEqual(s['edited'][nov]['total'],138738)
        self.assertEqual(s['edited'][nov]['members']['陈宇'],56086)
        self.assertEqual(s['edited'][nov]['categories']['餐饮'],38118)
        self.assertEqual(s['initial']['2026-10'],s['edited']['2026-10'])

    def test_receipt_recovery_and_named_scores(self):
        raw=dict(alias='opaque',scores={n:15 for n in DIMENSIONS},total=75,evidence=['sample']*5,
                 uncertainty='limited',interaction_evidence='observed',persistence='pass',burden='usual')
        normalized=normalize(raw,'opaque')
        with self.assertRaises(ValueError):normalize(dict(raw,total=80),'opaque')
        with self.assertRaises(ValueError):normalize(dict(raw,scores={'other':15}),'opaque')
        self.assertEqual(raw['scores'],dict.fromkeys(DIMENSIONS,15))
        with tempfile.TemporaryDirectory() as root:
            receipt={}
            job=dict(alias='opaque',image_sha256='screens-and-actions',purpose='calibration',repeat=0)
            def interrupted(k):
                receipt[k]=dict(status='scored',score=normalized)
                raise InterruptedError
            def cached():
                return evaluate_once(root,job,'D01/0.1',{'model':'fixture'},lambda _:self.fail('duplicate submission'),
                                     receipt.get,validate=validate)
            with self.assertRaises(InterruptedError):
                evaluate_once(root,job,'D01/0.1',{'model':'fixture'},interrupted,receipt.get,validate=validate)
            self.assertEqual(cached()['score'],normalized)
            self.assertEqual(cached()['score'],normalized)

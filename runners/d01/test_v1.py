import unittest
from collections import Counter
from pathlib import Path
import json
from report_v1 import paired
from ratings_v1 import validate

class EvidenceTests(unittest.TestCase):
    def score(self):
        return dict(alias='blind',scores=[15]*5,total=75,evidence=['可见依据']*5,
                    persistence='pass',burden='usual',interaction_evidence='点击后出现反馈',
                    uncertainty='触屏未测',month_entry='no_confirmed_defect',narrow_layout='unobserved')

    def test_nested_fields_and_arithmetic(self):
        raw=self.score()
        raw['interaction']={k:raw.pop(k) for k in ('burden','interaction_evidence','uncertainty')}
        self.assertEqual(validate(raw,'blind'),self.score())
        raw['total']=80
        with self.assertRaises(ValueError):
            validate(raw,'blind')

    def test_factual_disagreement_survives_matching_totals(self):
        a=self.score()
        b={**a,'persistence':'fail','narrow_layout':'confirmed_defect'}
        result=paired([a,b])
        self.assertEqual(result['total_gap'],0)
        self.assertEqual(result['opposing_facts'],['persistence'])
        self.assertTrue(result['disagreement'])

    def test_every_block_has_all_twelve_combinations(self):
        root=Path(__file__).resolve().parents[2]
        design=json.loads((root/'benchmarks/D01-ledger/v1/order.json').read_text())
        rows=design['formal']
        self.assertEqual(len({r['id'] for r in rows}),60)
        for block in range(1,6):
            cells=Counter((r['config'],r['workflow']) for r in rows if r['block']==block)
            self.assertEqual(len(cells),12)
            self.assertEqual(set(cells.values()),{1})
        self.assertEqual(len(design['human_pairs']),6)

if __name__=='__main__':
    unittest.main()

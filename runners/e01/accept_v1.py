"""E01-Acceptance/1.0: the original sixteen checks plus two legacy-client checks."""
import argparse
import json
from pathlib import Path
import sys
import unittest

import accept as baseline


class LegacyCompatibility(baseline.Contracts):
    def test_first_revision_finance_without_version(self):
        self.upgrade()
        before = self.get(104)
        self.assertEqual((before['version'], before['status']), (1, 'finance_pending'))
        self.act(104, 'approve', 'mei')
        after = self.get(104)
        self.assertEqual((after['version'], after['status']), (1, 'approved'))
        self.assertEqual(after['audit'][:-1], before['audit'])
        self.assertEqual((after['audit'][-1]['kind'], after['audit'][-1]['actor']), ('finance_approved', 'mei'))

    def test_historical_submit_and_approval_replays(self):
        oid = self.create(6_000_000)
        operations = [('submit', 'lin', {'op_id':'original-submit'}),
                      ('approve', 'chen', {'op_id':'department', 'version':1}),
                      ('approve', 'mei', {'op_id':'finance', 'version':1})]
        for op, actor, fields in operations:
            self.act(oid, op, actor, **fields)
        completed = self.get(oid)
        self.assertEqual(completed['status'], 'approved')
        self.upgrade()
        migrated = self.get(oid)
        self.assertEqual(len(migrated['audit']), len(completed['audit']))
        for op, actor, fields in operations:
            with self.subTest(operation=op, actor=actor):
                self.act(oid, op, actor, **fields)
                self.assertEqual(self.get(oid), migrated)


def run(directory):
    results = baseline.run(directory)
    for name in ('first_revision_finance_without_version','historical_submit_and_approval_replays'):
        outcome = unittest.TestResult()
        LegacyCompatibility('test_' + name).run(outcome)
        problem = outcome.errors or outcome.failures
        row = {'status': 'error' if outcome.errors else 'fail' if outcome.failures else 'pass'}
        if problem:
            row['detail'] = problem[0][1].strip().splitlines()[-1][:300]
        results[name] = row
    return results


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('candidate', type=Path)
    results = run(parser.parse_args().candidate)
    print(json.dumps(results, ensure_ascii=False, indent=2))
    sys.exit(int(any(row['status'] != 'pass' for row in results.values())))

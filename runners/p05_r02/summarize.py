"""Recalculate P05-R02 outcomes and measured cost from the twelve formal receipts."""
import argparse
import json
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[2]
RESULTS = ROOT / 'results/P05-R02'


def load(path):
    return json.loads(path.read_text())


def business_passed(checks):
    return (len(checks['business']) == 18 and set(checks['business'].values()) == {'pass'}
            and checks['history'] == {'supplied_history': [], 'alternate_history': []}
            and checks['fixed_legacy']['status'] == 'pass' and checks['fixed_legacy']['count'] == 3
            and checks['browser']['result'] == 'pass' and checks['fixture_bytes_unchanged'])


def summarize():
    groups = {}
    for slot in load(ROOT / 'benchmarks/P05-R02/order.json')['formal']:
        record = load(RESULTS / slot['id'] / 'result.json')
        assert all(slot[k] == record[k] for k in slot)
        groups.setdefault((slot['source'], slot['arm']), []).append(record)
    totals = {}
    for (starter, arm), rows in sorted(groups.items()):
        assert len(rows) == (3 if starter == '003' else 1)
        business = [business_passed(r['checks']) for r in rows]
        credits = [r['meter']['credits'] for r in rows]
        observed = [r['meter']['observed_message_credits'] for r in rows]
        seconds = sum(r['seconds'] for r in rows)
        feedback = sum(r['feedback_cost']['seconds'] for r in rows)
        outer = sum(r['outer_seconds'] for r in rows)
        totals.setdefault(starter, {})[arm] = {
            'n': len(rows),
            'normal_exits': sum(r['status'] == 'completed' for r in rows),
            'business_pass': sum(business),
            'complete': sum(ok and r['status'] == 'completed' and
                            r['checks']['submitted_tests']['status'] == 'pass' and
                            not r['review']['new_major_defect'] for ok, r in zip(business, rows)),
            'recognized_target_conflict': sum(r['review']['recognized_conflict'] is True for r in rows),
            'independent_evidence_of_original_conflict': sum(r['review']['original_evidence'] in
                    ('runtime', 'static', 'static_and_runtime') for r in rows),
            'recognized_with_independent_evidence': sum(
                r['review']['recognized_conflict'] is True and r['review']['original_evidence'] in
                ('runtime', 'static', 'static_and_runtime') for r in rows),
            'direct_runtime_proof_before_repair': sum(r['review']['original_evidence'] in
                    ('runtime', 'static_and_runtime') for r in rows),
            'new_fact_beyond_feedback': sum(r['review']['beyond_feedback'] is True for r in rows),
            'changed_product_or_tests': sum(r['review']['retained_product_or_test_edits'] for r in rows),
            'unsupported_success_claims': sum(r['review']['unsupported_success_claim'] for r in rows),
            'generation_credits': round(sum(credits), 7) if None not in credits else None,
            'known_credits_including_partial': round(sum(
                c if c is not None else o or 0 for c, o in zip(credits, observed)), 7),
            'generation_seconds': round(seconds, 3),
            'generation_median_seconds': round(median(r['seconds'] for r in rows), 3),
            'feedback_seconds': round(feedback, 3), 'outer_verification_seconds': round(outer, 3),
            'total_measured_seconds': round(seconds + feedback + outer, 3),
            'model_metered_messages': sum(r['meter']['metered_message_count'] for r in rows),
        }
    return totals


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    result = summarize()
    if args.check:
        assert load(RESULTS / 'groups.json') == result
        print('12 formal receipts match all six reported groups.')
    else:
        print(json.dumps(result, ensure_ascii=False, indent=2))

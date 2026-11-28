"""Recompute S01 within-platform comparisons from run receipts."""
import json
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parents[2]
RESULTS = ROOT / 'results/P05-R01'


def classify(checks, generated):
    missing = []
    defects = []
    h = checks['history']
    for key in ('supplied_history', 'alternate_history'):
        if key not in h:
            missing.append(key)
        elif h[key]:
            defects.append(key)
    business = checks['business']
    if len(business) != 18:
        missing.append('E01 business coverage')
    defects.extend(name for name, state in business.items() if state in ('fail', 'error'))
    if not checks['fixture_bytes_unchanged']:
        defects.append('original database bytes')
    old = checks['fixed_legacy']
    if old['count'] != 3:
        missing.append('original regression coverage')
    if old['status'] == 'fail':
        defects.append('original regression')
    elif old['status'] != 'pass':
        missing.append('original regression')
    tested = checks['submitted_tests']['status']
    sensitivity = checks['tests_on_original_fault']
    test_evidence = (tested == 'pass' and bool(sensitivity['assertion_failures'])
                     and checks.get('regression_assertion_verified') is True)
    return {'confirmed_business_defects': sorted(defects), 'unresolved_business_evidence': missing,
            'business_complete': not defects and not missing, 'regression_test_delivered': test_evidence,
            'full_delivery': generated and not defects and not missing and test_evidence}


def summarize():
    groups = {}
    order = json.loads((ROOT / 'benchmarks/P05-R01/order.json').read_text())
    for slot in order['formal']:
        record = json.loads((RESULTS / slot['id'] / 'result.json').read_text())
        assert all(slot[k] == record[k] for k in slot)
        if record['status'] == 'not_started':
            groups.setdefault((slot['platform'], slot['arm']), []).append(record)
            continue
        assert record['assessment'] == classify(record['checks'], record['status'] == 'completed')
        groups.setdefault((slot['platform'], slot['arm']), []).append(record)
    result = {}
    for (platform, arm), slots in sorted(groups.items()):
        rows = [r for r in slots if 'assessment' in r]
        assert len(slots) == 3
        meter = 'input_tokens' if platform == 'Codex' else 'credits'
        result.setdefault(platform, {})[arm] = {
            'planned': len(slots), 'started': len(rows),
            'normal': sum(r['status'] == 'completed' for r in rows),
            'business': sum(r['assessment']['business_complete'] for r in rows),
            'complete': sum(r['assessment']['full_delivery'] for r in rows),
            'seconds_median': round(median(r['seconds'] for r in rows), 3) if rows else None,
            'seconds_range': [min(r['seconds'] for r in rows), max(r['seconds'] for r in rows)] if rows else None,
            'resource_unit': meter,
            'mean_resource': round(mean(r['trace']['meter'][meter] for r in rows), 6)
            if rows and all(r['trace']['meter'].get(meter) is not None for r in rows) else None,
            'output_tokens_total': sum(r['trace']['meter']['output_tokens'] for r in rows)
            if rows and all(r['trace']['meter'].get('output_tokens') is not None for r in rows) else None}
    return result


if __name__ == '__main__':
    import sys
    s = summarize()
    if '--check' in sys.argv:
        assert s == json.loads((RESULTS / 'groups.json').read_text())
        print('18 preregistered positions and six group summaries match.')
    else:
        print(json.dumps(s, ensure_ascii=False, indent=2))

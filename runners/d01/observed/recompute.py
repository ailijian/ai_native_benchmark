"""Offline recomputation of the 42-work D01 closeout. Run from any directory."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
from statistics import mean
import sys

ROOT = Path(__file__).resolve().parents[3]
FORMAL = ROOT / 'results/D01/formal'
OUT = ROOT / 'results/D01/observed-cohort'
sys.path.insert(0, str(ROOT / 'runners/d01/evaluation11'))
from packet11 import prepare
from scoring import parse_answer, score, verify_native

VIEWS = ('desktop', 'mobile')
CONDITIONS = ('N0', 'L0', 'PB1')
MODELS = ('C-H', 'C-L', 'Q-H', 'Q-L')
FAILURES = {'fail', 'pass_with_defect'}
UNRESOLVED = {'locator_unresolved', 'unsupported', 'not_run'}
CLASSES = ('all_pass', 'confirmed_defect', 'evidence_only')
ACTIONS = {'click', 'fill', 'select', 'key', 'reopen', 'fresh'}
PURPOSES = ('task', 'verification', 'setup')
OUTLIERS = {'formal-012', 'formal-014', 'formal-029'}


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def classify(views):
    values = {status for items in views.values() for status in items.values()}
    assert values and values <= FAILURES | UNRESOLVED | {'pass'}
    if values & FAILURES:
        return 'confirmed_defect'
    return 'all_pass' if values == {'pass'} else 'evidence_only'


def recover_terra(directory, receipt):
    """Recover only the terminal JSON delimiters approved for these original texts."""
    answer = receipt['final_answer']
    alias = receipt['alias']
    browser = directory / 'browser'
    source = browser / 'anonymous.json'
    meta, _, _, protocol = prepare(source if source.is_file() else browser, alias)
    assert receipt['protocol'] == protocol and all(receipt[k] == v for k,v in meta.items())
    astra = read(directory / 'design/Astra.json')
    verify_native(receipt, 'Terra', meta)
    verify_native(astra, 'Astra', meta)
    assert astra['alias'] == alias and astra['session_sha256'] != receipt['session_sha256']
    try:
        parse_answer(answer)
    except ValueError:
        pass
    else:
        raise ValueError('Expected original syntax error')
    if answer.endswith('"}'):
        fixed, change = answer[:-1] + ']}', 'insert closing array bracket before final object delimiter'
    elif answer.endswith('"}]}'):
        fixed, change = answer[:-3] + ']}', 'remove the extra object delimiter after the fifth string'
    elif directory.name == 'formal-009' and answer.endswith('两视口全部 R 项 pass 的独立验收记录支持。'):
        fixed, change = answer + '"]}', 'append closing string, array and object delimiters at EOF'
    else:
        raise ValueError('No unique terminal repair for this answer')
    parsed = parse_answer(fixed)
    assert set(parsed) == {'alias', 'scores', 'evidence'}
    result = score(parsed, alias)
    # The five source strings must each occur, byte-for-byte, in their original order.
    offset = answer.index('"evidence":[') + len('"evidence":[')
    for i, evidence in enumerate(result['evidence']):
        literal = json.dumps(evidence, ensure_ascii=False)[1:-1]
        assert answer.startswith('"'+literal, offset)
        offset += 1 + len(literal)
        if i < 4:
            assert answer[offset:offset+2] == '",'
            offset += 2
    assert answer[offset:] in ('"}', '"}]}', '')
    return {'id':directory.name,'source_sha256':digest(directory/'design/Terra.json'),
            'alias':alias,'session_sha256':receipt['session_sha256'],'original_status':receipt['status'],
            'terminal_change':change,'new_judge_calls':0,'recovered':result}


def method(event):
    if event['action'] != 'key':
        return event['action']
    label = event['detail']
    if re.match(r'^(?:Shift\+Tab|Tab)(?:\s|$)', label):
        return 'reverse_tab' if label.startswith('Shift') else 'tab'
    if label == 'Space' or label.startswith('空格启用'):
        return 'space'
    return 'other_key'


def operation_counts(browser, detail):
    all_counts = {p:Counter() for p in PURPOSES}
    tasks = defaultdict(lambda:{p:Counter() for p in PURPOSES})
    for e in browser['events']:
        if e['action'] not in ACTIONS:
            continue
        p = e['purpose']
        all_counts[p][method(e)] += 1
        if detail:
            tasks[e['task']][p][method(e)] += 1
    assert {k:sum(v.values()) for k,v in all_counts.items()} == browser['actions']
    return {'recorded':browser['actions'],'method_by_purpose':all_counts,**({'by_subtask':tasks} if detail else {})}


def classify_counts(rows, key):
    counts = Counter(r[key] for r in rows)
    return {k:counts[k] for k in CLASSES}


def ratings(rows, key):
    def describe(values):
        return {'n':len(values),'mean':mean(values) if values else None}
    result = {j:describe([r[key][j] for r in rows if r[key][j] is not None]) for j in ('Astra','Terra')}
    pairs = [r[key] for r in rows if all(n is not None for n in r[key].values())]
    result['pair'] = describe([(p['Astra']+p['Terra'])/2 for p in pairs])
    return result


def check_supported(receipt, original):
    if receipt['finding'] != 'supported':
        return
    events = receipt['events']
    if receipt['requirement'] == 'R07':
        assert [e['detail'] for e in events if e['action']=='choose_open_native'] == ['2026-10','2026-11']
        assert sum(e['action']=='native_popup_open' and e['detail'] is True for e in events)==2
        assert all(original['results'][k]['status']=='pass' for k in receipt['verified_original_routes'])
        assert {s['file'] for s in receipt['screenshots']}=={receipt['screen']+'-'+m+'.png' for m in ('2026-10','2026-11')}
        return
    assert sum(e['action']=='clipboard_positive_control' and e['detail']=='-1' for e in events)==2
    assert all(original['results'][k]['status']=='pass' for k in ('reject-date','recover-date','recover-amount'))
    for t in receipt['trials']:
        obs = t['observation']
        assert obs['mode']==t['mode'] and obs['method']==t['method']
        currency = lambda text: float(re.sub(r'[¥￥,\s]','',text))
        assert currency(obs['oldValue'])==48.35
        if obs['disposition']=='prevented':
            assert not obs['editable'] and currency(obs['entered'])==currency(obs['before'])
        else:
            assert obs['disposition']=='rejected' and obs['entered']=='-1'
        if obs['disposition']=='rejected' or obs['mode']=='add':
            assert obs['disabled'] or any(str(text).strip() for text in obs['feedback'])


def group(rows):
    return {'n':len(rows), 'original':classify_counts(rows,'strict'), 'supplement':classify_counts(rows,'supplement'),
            'original_design':ratings(rows,'original_scores'),'combined_design':ratings(rows,'available_scores')}


def calculate():
    baseline = read(FORMAL/'statistics.json')
    cohorts, recovered, operations, comparisons = [], [], {}, []
    receipts_seen = set()
    for row in baseline['rows']:
        if not row['browser_evidence']:
            assert row['status']=='not_started'
            continue
        n = row['id']
        directory = FORMAL/n
        prior, extended = {}, {}
        operations[n] = {}
        for side in VIEWS:
            file = directory/'browser'/(side+'.json')
            browser = read(file)
            prior[side] = browser['requirements']
            extended[side] = dict(prior[side])
            operations[n][side] = operation_counts(browser,n in OUTLIERS)
            assert prior[side] == row['viewports'][side]['requirements']
            for req in ('R07','R09'):
                if not any(row['viewports'][v]['requirements'][req] in UNRESOLVED for v in VIEWS):
                    continue
                receipt_path=OUT/'browser'/n/(side+'.json')
                r = read(receipt_path)
                assert (r['id'], r['screen'],r['requirement']) == (n,side,req)
                assert r['original_browser_sha256']==digest(file)
                assert r['application_manifest_sha256']==digest(directory/'result.json')
                assert r['viewport']==browser['viewport'] and r['engine']==browser['engine']
                for shot in r['screenshots']:
                    assert shot['sha256']==digest(receipt_path.parent/shot['file'])
                checks = {(trial['mode'],trial['method']) for trial in r['trials']}
                assert checks == ({('month','native')} if req=='R07' else
                                  {(mode,m) for mode in ('add','edit') for m in ('type','paste')})
                statuses = {trial['status'] for trial in r['trials']}
                assert r['finding']==('defect' if 'defect' in statuses else 'supported' if statuses=={'supported'} else 'unresolved')
                check_supported(r,browser)
                if prior[side][req] not in FAILURES:
                    if r['finding']=='supported':
                        extended[side][req]='pass'
                    elif r['finding']=='defect':
                        extended[side][req]='fail'
                receipts_seen.add(receipt_path)
                comparisons.append({'id':n,'view':side,'requirement':req,'original':prior[side][req],
                                    'supplemental_finding':r['finding'],'with_supplement':extended[side][req]})
        orig = {j:row['judges'][j]['total'] for j in ('Astra','Terra')}
        scores = dict(orig)
        terra = read(directory/'design/Terra.json').get('score')
        if orig['Terra'] is None:
            raw = read(directory/'design/Terra.json')
            assert raw['status']=='unusable_response'
            recovery = recover_terra(directory,raw)
            recovered.append(recovery)
            scores['Terra'] = recovery['recovered']['total']
            terra = recovery['recovered']
        astra = read(directory/'design/Astra.json')['score']
        dim_gaps = [abs(a-b) for a,b in zip(astra['scores'],terra['scores'])]
        cohorts.append({'id':n,'config':row['config'],'workflow':row['workflow'],
                        'strict':classify(prior),'supplement':classify(extended),
                        'original_scores':orig,'available_scores':scores,
                        'paired_difference':{'terra_minus_astra':scores['Terra']-scores['Astra'],
                            'absolute_dimension_gaps':dim_gaps,
                            'flag':abs(scores['Terra']-scores['Astra'])>15 or max(dim_gaps)>=10}})
    assert receipts_seen==set((OUT/'browser').glob('formal-*/*.json'))
    def by(key, values):
        return {x:group([r for r in cohorts if r[key]==x]) for x in values}
    summary = {'review_base':'4ea78dbd33dce56ac22555671b6c59227126d697','planned':60,'observed':len(cohorts),
               'overall':group(cohorts),'by_model':by('config',MODELS),'by_workflow':by('workflow',CONDITIONS),
               'model_workflow':{c:{w:group([r for r in cohorts if (r['config'],r['workflow'])==(c,w)]) for w in CONDITIONS} for c in MODELS},
               'reviewed_requirements':comparisons,'works':cohorts}
    assert summary['overall']['original']==dict(zip(CLASSES,(20,17,5)))
    assert {r['id'] for r in recovered}=={'formal-007','formal-009','formal-011','formal-013'}
    return {'statistics.json':summary, 'terra-recovery.json':recovered, 'operations.json':operations}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    for name, result in calculate().items():
        if args.check:
            assert result==read(OUT/name),name
        else:
            (OUT/name).write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    print('Reconciled 42 works, eight eligible applications in two viewports and four original Terra answers.')

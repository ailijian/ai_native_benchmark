"""Recalculate L01 per-chain and balanced-group totals from the public receipts."""
import argparse
import hashlib
import json
from pathlib import Path
from statistics import median

from classify import classify

ROOT=Path(__file__).resolve().parents[2]
BASE=ROOT/'benchmarks/L01-procurement'
RESULTS=ROOT/'results/L01'


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def one_chain(slot, identities):
    directory=RESULTS/slot['id']
    previous={}
    past={}
    stages=[]
    review=read(directory/'review.json') if (directory/'review.json').exists() else {}
    verdict=read(directory/'review-disposition.json') if (directory/'review-disposition.json').exists() else {}
    for step in range(1,4):
        d=directory/f'R{step}'
        if not (d/'generation.json').exists():
            stages.append({'round':step,'status':'not_started_or_pending'})
            continue
        g=read(d/'generation.json')
        assert g['chain']==slot['id'] and g['agent']==slot['agent'] and g['workflow']==slot['workflow']
        assert g['round']==step and g['budget_seconds']==1200 and g['model']==g['native']['model']
        assert g['handoff_verified'] and g['prompt_sha256']==digest(BASE/'rounds'/f'R{step}.md')
        ident=g['native']['session_sha256']
        assert ident not in identities
        identities.add(ident)
        if step>1:assert stages[-1]['handoff_tree']==g['pre_prompt_private_tree']
        for name,sha in g['files'].items():assert digest(d/'candidate'/name)==sha
        if g['after_events_database_sha256']:
            assert digest(d/'after-events.sqlite3')==g['after_events_database_sha256']
        c=read(d/'acceptance.json')
        e=read(d/'events.json')
        actual=classify(step,c,e,previous,read(RESULTS/'initial-facts.json'),g['generation'],
                        verdict if step==3 else None)
        if (d/'result.json').exists():assert read(d/'result.json')==actual
        previous=e
        # Compare recurring contract tests. Scheduled business events use round-specific expectations.
        current={k:v for k,v in actual['checks'].items() if k.startswith(('contract/','e01/','project/','legacy/','browser/'))}
        regressions=[k for k,v in current.items() if past.get(k)=='pass' and v in ('fail','error')]
        recoveries=[k for k,v in current.items() if past.get(k) in ('fail','error') and v=='pass']
        stages.append({'round':step,'status':g['generation'],'complete':actual['complete'],
                       'functional':actual['functional'],'defects':actual['confirmed_product_defects'],
                       'unresolved':actual['unresolved'],'regressions':regressions,'recoveries':recoveries,
                       'seconds':g['seconds'],'tokens':g['native'].get('tokens',{}),
                       'credits':g['native'].get('final_credits'),'partial_message_credits':g['native'].get('message_credits'),
                       'handoff_tree':g['post_events_private_tree'],
                       'continuity_operations':len(e.get('events',[])),
                       'measurement_seconds':round(e.get('seconds',0)+c['incremental_seconds']+c['browser_seconds']
                           +c['project_tests_seconds']+sum(c['e01'][k]['seconds'] for k in ('business','browser','original_regression')),3)})
        past=current
    used=[x for x in stages if 'seconds' in x]
    return {**slot, 'rounds':stages, 'launched':len(used),'all_three_complete':len(used)==3 and all(r['complete'] for r in used),
            'final_functional':stages[-1].get('functional'),'final_complete':stages[-1].get('complete'),
            'seconds':round(sum(r['seconds'] for r in used),3),
            'tokens':{k:sum(r['tokens'].get(k,0) for r in used) for k in sorted({k for r in used for k in r['tokens']})},
            'observed_credits':round(sum(r['credits'] if r['credits'] is not None else r['partial_message_credits'] or 0 for r in used),6) if slot['agent']=='Qoder CN' and used else None,
            'credits_terminal_rounds':sum(r['credits'] is not None for r in used),
            'review':review.get('status','not_run'),'review_seconds':review.get('seconds',0),
            'review_credits':review.get('native',{}).get('final_credits'),
            'major_findings':verdict.get('confirmed_major',[])}


def group(rows):
    elapsed=[r['seconds'] for r in rows if r['launched']==3]
    by_round=[]
    for i in range(3):
        rounds=[r['rounds'][i] for r in rows]
        by_round.append({'started':sum('seconds' in x for x in rounds),'normal':sum(x['status']=='generated' for x in rounds),
                         'complete':sum(x.get('complete') is True for x in rounds)})
    return {'chains':len(rows),'by_round':by_round,'all_three_complete':sum(r['all_three_complete'] for r in rows),
            'final_functional':sum(r['final_functional'] is True for r in rows),'final_complete':sum(r['final_complete'] is True for r in rows),
            'median_chain_seconds':median(elapsed) if elapsed else None,'total_seconds':round(sum(r['seconds'] for r in rows),3),
            'input_tokens':sum(r['tokens'].get('input_tokens',0) for r in rows),'cached_input_tokens':sum(r['tokens'].get('cached_input_tokens',0) for r in rows),
            'output_tokens':sum(r['tokens'].get('output_tokens',0) for r in rows),'observed_credits':round(sum(r['observed_credits'] or 0 for r in rows),6),
            'reviews_complete':sum(r['review']=='completed' for r in rows)}


def summarize():
    if (BASE/'freeze.json').exists():
        for name,sha in read(BASE/'freeze.json')['files'].items():assert digest(ROOT/name)==sha,name
    order=read(BASE/'order.json')
    ids=set()
    cal=[one_chain(s,ids) for s in order['calibration']]
    formal=[one_chain(s,ids) for s in order['formal']]
    return {'calibration':cal,'formal':formal,'groups':{agent:{w:group([r for r in formal if r['agent']==agent and r['workflow']==w])
            for w in ('N0','L0','PB1')} for agent in ('Codex','Qoder CN')}}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true')
    if parser.parse_args().check:
        assert summarize()==read(RESULTS/'summary.json')
        print('Chain outcomes, costs and frozen identities match.')
    else:print(json.dumps(summarize(),ensure_ascii=False,indent=2))

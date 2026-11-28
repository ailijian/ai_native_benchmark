"""Recompute the registered D01 cohort with the accepted 42-work snapshot held fixed."""
import argparse
from collections import Counter
import json
from pathlib import Path
import sys

from summary import DATA, PLAN, FLOW, MODELS, REQUIREMENTS, SCREENS, cell, describe, read, sha
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'observed'))
from recompute import classify, FAILURES, UNRESOLVED, recover_terra, check_supported
from packet11 import prepare
from scoring import parse_answer, verify_native, score

OUT = DATA.parent/'continuation'


def supplement(directory, views):
    extended = {side: dict(view) for side,view in views.items()}
    findings=[]
    for req in ('R07','R09'):
        if not any(view[req] in UNRESOLVED for view in views.values()):
            continue
        for side in SCREENS:
            parent=OUT/'supplement'/directory.name
            file=parent/req/(side+'.json')
            if not file.exists():
                file=parent/(side+'.json')
            if not file.exists() or read(file)['requirement']!=req:
                findings.append({'view':side,'requirement':req,'finding':'awaiting_evidence'})
                continue
            rec=read(file)
            browser=directory/'browser'/(side+'.json')
            original=read(browser)
            assert (rec['id'],rec['screen'],rec['requirement'])==(directory.name,side,req)
            assert rec['original_browser_sha256']==sha(browser) and rec['application_manifest_sha256']==sha(directory/'result.json')
            assert rec['viewport']==original['viewport'] and rec['engine']==original['engine']
            for shot in rec['screenshots']:
                assert sha(file.parent/shot['file'])==shot['sha256']
            checks={(r['mode'],r['method']) for r in rec['trials']}
            assert checks==({('month','native')} if req=='R07' else {(m,t) for m in ('add','edit') for t in ('type','paste')})
            states={r['status'] for r in rec['trials']}
            finding='defect' if 'defect' in states else 'supported' if states=={'supported'} else 'unresolved'
            assert rec['finding']==finding
            check_supported(rec,original)
            if extended[side][req] not in FAILURES and finding!='unresolved':
                extended[side][req]='pass' if finding=='supported' else 'fail'
            findings.append({'view':side,'requirement':req,'finding':finding,'receipt':str(file.relative_to(OUT))})
    return classify(extended),findings


def summarize(rows):
    paired=[r for r in rows if r['design_mean'] is not None]
    return {'planned':len(rows),'status':dict(Counter(r['status'] for r in rows)),
            'started':sum(r['status']!='not_started' for r in rows),
            'with_interface':sum(r['browser_evidence'] for r in rows),
            'strict':dict(Counter(r['strict'] for r in rows if r['strict'])),
            'supplement':dict(Counter(r['supplement'] for r in rows if r['supplement'])),
            'within_budget_all_pass':sum(r['status']=='generated' and r['supplement']=='all_pass' for r in rows),
            'original_pairs':sum(r['paired_original'] for r in rows),'available_pairs':len(paired),
            'flagged_pairs':sum(r['score_gap_flag'] for r in paired),
            'design':{j:describe([r['scores'][j] for r in rows if r['scores'].get(j) is not None]) for j in ('Astra','Terra')},
            'paired_total':describe([r['design_mean'] for r in paired]),
            'seconds':describe([r['seconds'] for r in rows if r['seconds'] is not None]),
            'generation_usage':{k:{'n':len(vals),'sum':sum(vals)} for k in ('credits','message_credits_observed','input_tokens','cached_input_tokens','output_tokens')
                                if (vals:=[r['usage'][k] for r in rows if r['usage'].get(k) is not None])}}


def recompute():
    historical={r['id']:r for r in read(DATA.parent/'observed-cohort/statistics.json')['works']}
    snapshot=read(OUT/'snapshot.json')['entries']
    old_snapshot=read(DATA/'snapshot.json')['entries']
    slots=read(PLAN)['formal']
    assert set(snapshot)=={s['id'] for s in slots} and len(slots)==60 and len(historical)==42
    rows=[]
    recoveries=[]
    for slot in slots:
        n=slot['id']
        d=DATA/n
        src=cell(slot,snapshot[n])
        row={**slot,'status':src['status'],'reason':src['not_started_reason'],'historical':n in historical,
             'seconds':src.get('seconds'),'usage':src.get('usage',{}),'browser_evidence':src['browser_evidence'],
             'strict':None,'supplement':None,'findings':[],'paired_original':bool(src['paired']),
             'scores':{},'design_mean':None,'score_gap_flag':None}
        if n in historical:
            assert snapshot[n]==old_snapshot[n]
            h=historical[n]
            row.update(strict=h['strict'],supplement=h['supplement'],scores=h['available_scores'],
                       score_gap_flag=h['paired_difference']['flag'])
        elif src['generation_evidence']:
            gen=read(d/'result.json')
            for name,digest in gen['files'].items():
                assert sha(d/'app'/name)==digest
            if src['browser_evidence']:
                views={side:src['viewports'][side]['requirements'] for side in SCREENS}
                row['strict']=classify(views)
                row['supplement'],row['findings']=supplement(d,views)
                for side in SCREENS:
                    for shot in read(d/'browser'/(side+'.json'))['screenshots']:
                        assert sha(d/'browser'/shot['file'])==shot['sha256']
            vectors={}
            for judge in src['judges']:
                native=read(d/'design'/(judge+'.json'))
                if native['status']=='scored':
                    b=d/'browser'
                    meta,_,_,protocol=prepare(b/'anonymous.json' if (b/'anonymous.json').is_file() else b,native['alias'])
                    verify_native(native,judge,meta)
                    assert native['protocol']==protocol and all(native[k]==v for k,v in meta.items())
                    val=score(parse_answer(native['final_answer']),native['alias'])
                    assert val==native['score']
                elif judge=='Terra' and native['status']=='unusable_response' and (d/'design/Astra.json').is_file():
                    try:
                        recovery=recover_terra(d,native)
                    except (ValueError,AssertionError):
                        continue
                    recoveries.append(recovery)
                    val=recovery['recovered']
                else:
                    continue
                row['scores'][judge]=val['total']
                vectors[judge]=val['scores']
            if len(vectors)==2:
                a,b=(read(d/'design'/(j+'.json')) for j in ('Astra','Terra'))
                assert a['session_sha256']!=b['session_sha256'] and a['alias']==b['alias']
                gap=abs(row['scores']['Astra']-row['scores']['Terra'])
                row['score_gap_flag']=gap>15 or any(abs(x-y)>=10 for x,y in zip(vectors['Astra'],vectors['Terra']))
        if len(row['scores'])==2 and all(x is not None for x in row['scores'].values()):
            row['design_mean']=sum(row['scores'].values())/2
        rows.append(row)
    groups={m:{w:summarize([r for r in rows if (r['config'],r['workflow'])==(m,w)]) for w in FLOW} for m in MODELS}
    return {'overall':summarize(rows),'new':summarize([r for r in rows if not r['historical']]),
            'groups':groups,'rows':rows}, recoveries


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    for name,data in zip(('statistics.json','parsed-supplements.json'),recompute()):
        if args.check:
            assert data==read(OUT/name),name
        else:
            (OUT/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    print('Verified all 60 registered positions and independent denominators.')

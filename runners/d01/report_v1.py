"""Summarize adjudicated evidence separately from the candidate calibration."""
import argparse
import json
from pathlib import Path
from collections import Counter
from statistics import mean,median,stdev
ROOT=Path(__file__).resolve().parents[2]
D=ROOT/'results/D01/v1'
MODELS={'C-H':'GPT-6 Astra','C-L':'GPT-5.6 Sol','Q-H':'Qwen3.8-Max','Q-L':'Qwen3.8-Flash'}
JUDGES=('C-H','C-T')

def read(p):
    return json.loads(p.read_text())

def paired(scores):
    if len(scores)!=2:return None
    a,b=scores
    dims=[None if x is None or y is None else (x+y)/2 for x,y in zip(a['scores'],b['scores'])]
    opposite=[]
    for k in ('persistence','burden','month_entry','narrow_layout'):
        if a[k]!=b[k] and 'unobserved' not in (a[k],b[k]):opposite.append(k)
    totals=[s['total'] for s in scores]
    delta=abs(totals[0]-totals[1]) if None not in totals else None
    gaps=[i+1 for i,(x,y) in enumerate(zip(a['scores'],b['scores'])) if None not in (x,y) and abs(x-y)>=10]
    return dict(dimensions=dims,total=None if None in totals else mean(totals),total_gap=delta,
                dimension_gaps=gaps,opposing_facts=opposite,disagreement=bool((delta or 0)>15 or gaps or opposite))

def qualification():
    out={}
    for c in JUDGES:
        items, exceptions, usable = {}, [], 0
        for n,r in [('cal-002',0),('cal-002',1),('control-save',0),('control-burden',0),('cal-004',0),('cal-006',0)]:
            p=D/'judging/qualification'/n/f'{c}-{r}.json'
            if not p.exists():continue
            receipt=read(p)
            if receipt['status']=='scored':
                items[n+str(r)]=receipt['score']
                usable+=1
            elif receipt.get('final_answer'):
                try:
                    raw=json.loads(receipt['final_answer'].strip().removeprefix('```json').removesuffix('```'))
                    dims=raw['scores']
                    if (raw['alias']==receipt['alias'] and len(dims)==5 and
                        all(type(x) is int and x in range(0,21,5) for x in dims) and sum(dims)!=raw['total']):
                        exceptions.append(dict(item=n,repeat=r,reported_total=raw['total'],sum_of_dimensions=sum(dims)))
                        items[n+str(r)]=raw
                except (ValueError,KeyError,TypeError):
                    pass
        if len(items)<6:
            out[c]=dict(usable=usable,qualified=False,observations=len(items),arithmetic_exceptions=exceptions)
            continue
        a,r=items['cal-0020'],items['cal-0021']
        repeat=[abs(x-y) if None not in (x,y) else None for x,y in zip(a['scores'],r['scores'])]
        delta=abs(a['total']-r['total']) if None not in (a['total'],r['total']) else None
        burden=items['control-burden0']
        checks=dict(complete_score_receipts=usable==6,original_persists=a['persistence']=='pass',lost_save=items['control-save0']['persistence']=='fail',
                    burden=burden['burden']=='extra_steps' and a['burden']=='usual',
                    interaction_penalty=None not in (burden['scores'][2],a['scores'][2]) and burden['scores'][2]<a['scores'][2],
                    month=items['cal-0040']['month_entry']=='confirmed_defect',narrow=items['cal-0060']['narrow_layout']=='confirmed_defect',
                    repeat=delta is not None and delta<=10 and all(x is not None and x<=5 for x in repeat))
        out[c]=dict(usable=usable,qualified=all(checks.values()),checks=checks,arithmetic_exceptions=exceptions,
                    repeat_total_gap=delta,repeat_dimension_gaps=repeat)
    return out

def spread(values):
    usable=[x for x in values if x is not None]
    if not usable:return dict(n=0)
    return dict(n=len(usable),mean=mean(usable),median=median(usable),minimum=min(usable),maximum=max(usable),
                sample_sd=stdev(usable) if len(usable)>1 else None)

def evidence(n,phase):
    base=D/n
    browser={side:read(base/'browser'/(side+'.json')) for side in ('desktop','mobile')
             if (base/'browser'/(side+'.json')).exists()}
    scores={}
    judge_cost={}
    for judge in JUDGES:
        f=D/'judging'/phase/n/(judge+'-0.json')
        if not f.exists():continue
        receipt=read(f)
        judge_cost[judge]={k:receipt.get(k) for k in ('status','seconds','usage')}
        if receipt['status']=='scored':scores[judge]=receipt['score']
    pair=paired(list(scores.values()))
    if pair:
        rules={'persistence':'R08','month_entry':'R07','narrow_layout':'R10'}
        pair['fact_disagreements_with_browser_evidence']=[
            {'field':field,'requirement':rules[field],
             'browser':{s:b['requirements'][rules[field]] for s,b in browser.items()}}
            for field in pair['opposing_facts'] if field in rules and any(
                b['requirements'][rules[field]] in ('pass','pass_with_defect','fail') for b in browser.values())]
    return dict(requirements={s:b['requirements'] for s,b in browser.items()},
                operations={s:b['actions'] for s,b in browser.items()},
                complete=all(b['complete'] for b in browser.values()) if len(browser)==2 else None,
                scores={j:{k:v[k] for k in ('scores','total')} for j,v in scores.items()},
                paired=pair,judging_resources=judge_cost)

def calibration():
    cells=[]
    for i in (*range(1,7),*range(13,19)):
        n=f'cal-{i:03}'
        path=(D.parent/n if i<=6 else D/n)/'result.json'
        if not path.exists():continue
        g=read(path)
        cells.append(dict(id=n,config=g['config'],workflow=g['workflow'],status=g['status'],
                          seconds=g['seconds'],usage=g['usage'],**evidence(n,'calibration')))
    return cells

def forecast(cells):
    out={}
    for service in ('C','Q'):
        subset=[row for row in cells if row['config'].startswith(service)]
        result={'measured_cells':len(subset),'planned_generations':30}
        if len(subset)==6:
            result['projected_serial_seconds']=round(sum(r['seconds'] for r in subset)*5,2)
            if service=='C':
                for key in ('input_tokens','cached_input_tokens','output_tokens'):
                    result[key]=sum(r['usage'][key] for r in subset)*5
            else:
                metered=[r for r in subset if 'message_credits_observed' in r['usage']]
                result['cells_with_message_credits']=len(metered)
                result['cells_without_final_meter']=sum(r['usage'].get('credits') is None for r in subset)
                result['five_times_observed_message_credits']=round(sum(r['usage']['message_credits_observed'] for r in metered)*5,3)
        out[service]=result
    return out

def by_group(rows):
    groups=[]
    for config in MODELS:
        for flow in ('N0','L0','PB1'):
            cell=[r for r in rows if r['config']==config and r['workflow']==flow]
            paired_rows=[r['paired'] for r in cell if r.get('paired')]
            groups.append(dict(config=config,workflow=flow,planned=len(cell),
                               started=sum(r['status']!='not_started' for r in cell),
                               generated=sum(r['status']=='generated' for r in cell),
                               complete=sum(r['complete'] is True for r in cell),
                               both_viewports=sum(r['complete'] is not None for r in cell),
                               paired_n=len(paired_rows),paired_total=spread([p['total'] for p in paired_rows]),
                               seconds=spread([r.get('seconds') for r in cell])))
    return groups

def summary():
    plan=read(ROOT/'benchmarks/D01-ledger/v1/order.json')['formal']
    rows=[]
    decision_path=D/'decision.json'
    held=decision_path.exists() and read(decision_path).get('formal_release') is False
    for slot in plan:
        d=D/slot['id'];p=d/'result.json';rec=read(p) if p.exists() else {}
        ev=evidence(slot['id'],'formal')
        rows.append({**slot,'status':rec.get('status','not_started'),
                     'not_started_reason':'retained_qualification_gate' if held and not rec else None,**ev,'seconds':rec.get('seconds'),'usage':rec.get('usage',{})})
    cells=calibration()
    return dict(formal=rows,planned=len(plan),statuses=dict(Counter(x['status'] for x in rows)),
                complete=sum(x['complete'] is True for x in rows),evaluated=sum(x['complete'] is not None for x in rows),groups=by_group(rows),
                qualification=qualification(),calibration=cells,forecast=forecast(cells))

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--check',action='store_true');args=parser.parse_args()
    target=D/'statistics.json';data=summary()
    if args.check:
        if read(target)!=data:raise SystemExit('summary mismatch')
        print('60 positions reconciled')
    else:target.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')

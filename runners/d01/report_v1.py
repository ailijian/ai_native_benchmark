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
        items={}
        for n,r in [('cal-002',0),('cal-002',1),('control-save',0),('control-burden',0),('cal-004',0),('cal-006',0)]:
            p=D/'judging/qualification'/n/f'{c}-{r}.json'
            if p.exists() and read(p).get('status')=='scored':
                items[n+str(r)] = read(p)['score']
        if len(items)<6:
            out[c]=dict(usable=len(items),qualified=False);continue
        a,r=items['cal-0020'],items['cal-0021']
        repeat=[abs(x-y) if None not in (x,y) else None for x,y in zip(a['scores'],r['scores'])]
        delta=abs(a['total']-r['total']) if None not in (a['total'],r['total']) else None
        burden=items['control-burden0']
        checks=dict(original_persists=a['persistence']=='pass',lost_save=items['control-save0']['persistence']=='fail',
                    burden=burden['burden']=='extra_steps' and a['burden']=='usual',
                    interaction_penalty=None not in (burden['scores'][2],a['scores'][2]) and burden['scores'][2]<a['scores'][2],
                    month=items['cal-0040']['month_entry']=='confirmed_defect',narrow=items['cal-0060']['narrow_layout']=='confirmed_defect',
                    repeat=delta is not None and delta<=10 and all(x is not None and x<=5 for x in repeat))
        out[c]=dict(usable=6,qualified=all(checks.values()),checks=checks,repeat_total_gap=delta,repeat_dimension_gaps=repeat)
    return out

def spread(values):
    usable=[x for x in values if x is not None]
    if not usable:return dict(n=0)
    return dict(n=len(usable),mean=mean(usable),median=median(usable),minimum=min(usable),maximum=max(usable),
                sample_sd=stdev(usable) if len(usable)>1 else None)

def summary():
    plan=read(ROOT/'benchmarks/D01-ledger/v1/order.json')['formal']
    rows=[]
    for slot in plan:
        d=D/slot['id'];p=d/'result.json';rec=read(p) if p.exists() else {}
        browser={s:read(d/'browser'/(s+'.json')) for s in ('desktop','mobile') if (d/'browser'/(s+'.json')).exists()}
        scores=[]
        for j in JUDGES:
            f=D/'judging/formal'/slot['id']/(j+'-0.json')
            if f.exists() and read(f).get('status')=='scored': scores.append(read(f)['score'])
        rows.append({**slot,'status':rec.get('status','not_started'),'complete':len(browser)==2 and all(x['complete'] for x in browser.values()),
                     'browser_coverage':len(browser),'scores':len(scores),'paired':paired(scores),'seconds':rec.get('seconds'),'usage':rec.get('usage',{})})
    return dict(formal=rows,planned=len(plan),statuses=dict(Counter(x['status'] for x in rows)),
                complete=sum(x['complete'] for x in rows),qualification=qualification())

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--check',action='store_true');args=parser.parse_args()
    target=D/'statistics.json';data=summary()
    if args.check:
        if read(target)!=data:raise SystemExit('summary mismatch')
        print('60 positions reconciled')
    else:target.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n')

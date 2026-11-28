"""Reconstruct the blind input from public original screenshots and action transcripts."""
import hashlib
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
RESULTS=ROOT/'results/D01'
STATES = {'desktop':('overview','history','edit','reopen'),
          'mobile':('overview','entry','added','members','error','gate')}
def canonical(x):return json.dumps(x,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()
def sha(b):return hashlib.sha256(b).hexdigest()
def packet(item,alias,repeat):
    base=RESULTS/item/'browser'
    files=[];labels=[];events=[]
    for screen,names in STATES.items():
        rec=json.loads((base/(screen+'.json')).read_text())
        by={f['label']:f for f in rec['screenshots']}
        for name in names:
            f=by.get(name) or (by.get('T07-stopped') if name=='reopen' else None)
            if f:
                files.append(base/f['file'])
                labels.append(screen+' '+f['label'])
        events.append({'viewport':screen,'outcomes':rec['results'],'operations':rec['events']})
    transcript=json.dumps(events,ensure_ascii=False,separators=(',',':'))
    template=(ROOT/'judges/D01/request.txt').read_text()
    anchors=(ROOT/'judges/D01/rubric.md').read_text().split('候选裁判均接受')[0].rstrip()
    task=(ROOT/'benchmarks/D01-ledger/prompt.txt').read_text()
    request=template.replace('{alias}',alias).replace('{rubric}',anchors).replace('{task}',task).replace(
        '{screens}',', '.join(labels)).replace('{events}',transcript)
    images=[sha(f.read_bytes()) for f in files]
    meta=dict(item=item,alias=alias,repeat=repeat,purpose='calibration',image_sha256=sha(canonical([images,transcript])),
              screens=images,screen_files=[p.relative_to(RESULTS).as_posix() for p in files],
              request_sha256=sha(request.encode()))
    return meta,request,sha(canonical([template,anchors,task]))

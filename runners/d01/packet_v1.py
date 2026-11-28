"""Reconstruct a 1.0 request using checked, anonymous real browser evidence."""
import json
from packet import ROOT, canonical, sha
D = ROOT/'results/D01/v1'
B = ROOT/'benchmarks/D01-ledger'
J = ROOT/'judges/D01'
STATES = {'desktop': ('overview','categories','history','edit','reopen'),
          'mobile': ('overview','entry','history','edit','members','error','gate')}

def packet(item, alias, repeat=0, purpose='calibration'):
    base = D/item/'browser'
    files, labels, missing, records = [], [], [], []
    for screen, states in STATES.items():
        rec = json.loads((base/(screen+'.json')).read_text())
        shots = {x['label']: x for x in rec['screenshots']}
        records.append({key: rec[key] for key in ('screen','requirements','results','events','actions','layouts','feedback')})
        if 'initial-blocked' in shots:
            shot = shots['initial-blocked']
            path = base/shot['file']
            if sha(path.read_bytes()) != shot['sha256']:
                raise ValueError('blocked-state screenshot hash mismatch')
            files.append(path)
            labels.append(screen+' 初始阻断状态')
        for name in states:
            shot = shots.get(name)
            if name == 'reopen' and not shot:
                shot = shots.get('T07-stopped')
            if not shot:
                if name != 'gate':
                    missing.append(screen+' '+name)
                continue
            path = base/shot['file']
            if sha(path.read_bytes()) != shot['sha256']:
                raise ValueError('screenshot hash mismatch')
            files.append(path)
            labels.append(screen+' '+shot['label'])
    transcript = json.dumps(records,ensure_ascii=False,separators=(',',':'))
    semantics = (B/'v1/protocol.md').read_text().split('## 功能与交互')[1].split('## 校准与正式资格')[0].strip()
    parts = {'task': (B/'prompt.txt').read_text(), 'environment': (B/'environment.txt').read_text(),
             'rubric': (J/'rubric.md').read_text().split('候选裁判均接受')[0].strip(), 'requirements':semantics}
    template = (J/'v1/request.txt').read_text()
    request = template.format(**parts, alias=alias, screens='、'.join(labels), missing='、'.join(missing) or '无', events=transcript)
    hashes = [sha(p.read_bytes()) for p in files]
    return (dict(item=item,alias=alias,repeat=repeat,purpose=purpose,image_sha256=sha(canonical([hashes,transcript])),
                 screens=hashes,screen_files=[p.relative_to(D).as_posix() for p in files],request_sha256=sha(request.encode())),
            request,sha(canonical([template,parts])))

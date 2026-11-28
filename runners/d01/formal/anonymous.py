"""Make a reproducible blind bundle for unusual controls or a partially observable interface."""
import json
import re
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'evaluation11'))
from packet11 import browser_bundle

def key_labels(value):
    if isinstance(value,dict):
        return {k:key_labels(v) for k,v in value.items()}
    if isinstance(value,list):
        return [key_labels(v) for v in value]
    # A visible keypad can list its zero on a fresh line. JSON escaping turns
    # that into a string containing 'n0', also an anonymous-identity filter term.
    if isinstance(value,str) and re.search(r'\n0\b',value):
        return ' '.join(value.splitlines())
    return value

def bundle(browser):
    result=browser_bundle(browser)
    result['observations']=key_labels(result['observations'])
    # Preserve a real first-observed screen if all named task states for that
    # viewport were unavailable. The missing target states remain explicit.
    for view in ('desktop','mobile'):
        if any(s['label'].startswith(view+' ') for s in result['screens']):continue
        available=json.loads((browser/(view+'.json')).read_text())['screenshots']
        if available:
            result['screens'].append({**available[0],'label':view+' 首个实际可见状态 · '+available[0]['label']})
    return result

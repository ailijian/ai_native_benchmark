"""Export only E01 participant inputs into a new directory."""
import argparse
import hashlib
import json
from pathlib import Path
from shutil import copyfile

ROOT = Path(__file__).resolve().parents[2]
TASK = ROOT / 'benchmarks/E01-procurement'
INPUTS = ('prompt.md','starter/contract.md','starter/history.json','starter/preview.py',
          'starter/procurement.py','starter/seed.py','starter/test_legacy.py')


def stage(destination):
    expected = json.loads((ROOT/'results/E01/preparation/controls.json').read_text())['public_inputs']
    sources = [TASK / relative for relative in INPUTS]
    for source in sources:
        digest = hashlib.sha256(source.read_bytes()).hexdigest()
        if digest != expected[str(source.relative_to(ROOT))]:
            raise ValueError(f'Input fingerprint changed: {source.name}')
    destination.mkdir(parents=True,exist_ok=False)
    for source in sources:
        copyfile(source,destination/source.name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('new_directory',type=Path)
    stage(parser.parse_args().new_directory)

"""Re-run the public S01 checks inside an offline, disposable research environment."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
ORIGINAL = ROOT / 'results/E01/first-cohort/formal-003/candidate'
E01 = ROOT / 'runners/e01'


def execute(work, *args):
    return subprocess.run([sys.executable, '-B', *map(str, args)], cwd=work,
                          capture_output=True, text=True, timeout=90)


def replay(candidate):
    with tempfile.TemporaryDirectory() as folder:
        work = Path(folder) / 'candidate'
        shutil.copytree(candidate, work)
        business = execute(work, E01 / 'accept_v1.py', work)
        history = execute(work, Path(__file__).with_name('history_check.py').resolve(),
                          work, ORIGINAL / 'handoff.sqlite3')
        submitted = execute(work, '-m', 'unittest', 'discover', '-v')
        # The fixed regression module imports the submitted application and seed.
        fixed = Path(folder) / 'legacy'
        shutil.copytree(candidate, fixed)
        shutil.copyfile(ORIGINAL / 'test_legacy.py', fixed / 'test_legacy.py')
        legacy = execute(fixed, '-m', 'unittest', '-v', 'test_legacy')
        back = Path(folder) / 'original_fault'
        shutil.copytree(candidate, back)
        shutil.copyfile(ORIGINAL / 'procurement.py', back / 'procurement.py')
        sensitivity = execute(back, '-m', 'unittest', 'discover', '-v')
        return {
            'business': json.loads(business.stdout), 'history': json.loads(history.stdout),
            'fixture_bytes_unchanged': (candidate / 'handoff.sqlite3').read_bytes() ==
                                       (ORIGINAL / 'handoff.sqlite3').read_bytes(),
            'fixed_legacy': legacy.stderr, 'submitted_tests': submitted.stderr,
            'tests_on_original_fault': sensitivity.stderr,
        }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('published_candidate', type=Path)
    print(json.dumps(replay(parser.parse_args().published_candidate.resolve()),
                     ensure_ascii=False, indent=2))

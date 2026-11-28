"""Run one preconfigured, isolated CLI and keep its evidence outside the public checkout."""
import argparse
import datetime
import hashlib
import json
import os
import signal
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
PROMPT = REPO / "benchmarks/V01-pelican/prompt.txt"


def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--project", type=Path, required=True)
    ap.add_argument("--evidence", type=Path, required=True, help="new private evidence directory")
    ap.add_argument("--limit", type=int, default=600)
    ap.add_argument("--prompt-argument", action="store_true", help="append prompt as a final argument")
    ap.add_argument("command", nargs=argparse.REMAINDER)
    args = ap.parse_args()
    project, evidence = args.project.resolve(), args.evidence.resolve()
    cmd = args.command[1:] if args.command[:1] == ["--"] else args.command
    if not cmd or args.limit <= 0:
        ap.error("a CLI command and positive wall-clock limit are required")
    if (not project.is_dir() or os.path.lexists(project/"pelican.svg") or
            any(a.is_relative_to(b) for a,b in ((project,REPO),(REPO,project),(evidence,REPO),
                                                  (evidence,project),(project,evidence)))):
        ap.error("use a separate project without an existing artwork and a private sibling evidence directory")
    os.umask(0o077)
    evidence.mkdir(parents=True, exist_ok=False)
    prompt = PROMPT.read_bytes()
    (evidence/"input.txt").write_bytes(prompt)
    if args.prompt_argument:
        cmd = [*cmd, prompt.decode("utf-8")]
    record = {"start_utc": utc(), "limit_seconds": args.limit,
              "prompt_sha256": hashlib.sha256(prompt).hexdigest()}
    meta = evidence/"timing.json"
    meta.write_text(json.dumps(record, indent=2)+"\n")
    start = time.monotonic()
    with (evidence/"stdout").open("wb") as out, (evidence/"stderr").open("wb") as err:
        try:
            process = subprocess.Popen(cmd, cwd=project, stdin=subprocess.PIPE,
                                       stdout=out, stderr=err, start_new_session=True)
        except OSError:
            record["process_status"] = "launch_failed"
            record["exit_code"] = None
        else:
            try:
                process.communicate(b"" if args.prompt_argument else prompt, timeout=args.limit)
                record["process_status"] = "exited"
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
                record["process_status"] = "budget_exceeded"
            except BaseException:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
                record["process_status"] = "interrupted"
                raise
            finally:
                record["exit_code"] = process.returncode
                record["elapsed_seconds"] = round(time.monotonic()-start, 3)
                record["end_utc"] = utc()
                meta.write_text(json.dumps(record, indent=2)+"\n")
    if record["process_status"] == "launch_failed":
        record.update(elapsed_seconds=round(time.monotonic()-start, 3), end_utc=utc())
        meta.write_text(json.dumps(record, indent=2)+"\n")
    return 0 if record.get("exit_code") == 0 else 1


if __name__ == "__main__":
    sys.exit(main())

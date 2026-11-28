"""Materialize the eight byte-identical participant inputs for the first E01 cohort."""
import argparse
import hashlib
import json
from pathlib import Path
from shutil import copyfile

from stage import TASK, stage


def stage_first(destination):
    freeze = TASK / "first-cohort"
    manifest = json.loads((freeze / "inputs.json").read_text())["files"]
    database = freeze / "handoff.sqlite3"
    if hashlib.sha256(database.read_bytes()).hexdigest() != manifest[database.name]:
        raise ValueError("Synthetic historical database fingerprint changed")
    stage(destination)
    copyfile(database, destination / database.name)
    files = {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in destination.iterdir()}
    if files != manifest:
        raise ValueError("Staged project differs from the input manifest")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("new_directory", type=Path)
    stage_first(parser.parse_args().new_directory)

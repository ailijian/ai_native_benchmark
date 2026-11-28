"""Emit the V01 formal start queue. No provider access is needed."""
import csv
import hashlib
import sys

CONFIGS = ("C-H", "C-L", "Q-H", "Q-L")
CONDITIONS = ("N0", "L0", "PB1")
SEED = "ANB-B1-V01-order-1"


def order():
    index = 0
    for block in range(1, 6):
        cells = [(config, condition) for config in CONFIGS for condition in CONDITIONS]
        def key(cell):
            return hashlib.sha256("|".join((SEED, str(block), *cell)).encode()).digest()
        for config, condition in sorted(cells, key=key):
            index += 1
            yield f"run-{index:03}", block, config, condition


if __name__ == "__main__":
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(("id", "block", "config", "condition"))
    writer.writerows(order())

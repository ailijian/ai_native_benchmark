"""Build the old production-shaped synthetic database; never replace an existing file."""
import json
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

SCHEMA = """
CREATE TABLE users(id TEXT PRIMARY KEY, department TEXT NOT NULL);
CREATE TABLE roles(user_id TEXT REFERENCES users(id), role TEXT NOT NULL, PRIMARY KEY(user_id,role));
CREATE TABLE orders(id INTEGER PRIMARY KEY, title TEXT NOT NULL, supplier TEXT NOT NULL,
    amount_cents INTEGER NOT NULL CHECK(amount_cents>0), department TEXT NOT NULL,
    requester TEXT NOT NULL REFERENCES users(id), status TEXT NOT NULL, version INTEGER NOT NULL);
CREATE TABLE events(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id),
    kind TEXT NOT NULL, actor TEXT NOT NULL REFERENCES users(id), happened_at TEXT NOT NULL, version INTEGER NOT NULL);
CREATE TABLE order_versions(order_id INTEGER REFERENCES orders(id),version INTEGER,amount_cents INTEGER NOT NULL,
    PRIMARY KEY(order_id,version));
CREATE TABLE operations(order_id INTEGER REFERENCES orders(id), actor TEXT REFERENCES users(id),
    op_id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(order_id,actor,op_id));
"""


def seed(file):
    file = Path(file)
    file.touch(exist_ok=False)
    fixture = json.loads(Path(__file__).with_name('history.json').read_text())
    with closing(sqlite3.connect(file)) as db, db:
        db.execute('PRAGMA foreign_keys=ON')
        db.executescript(SCHEMA)
        for table in ('users','roles','orders','events','order_versions'):
            rows = fixture[table]
            names = tuple(rows[0])
            db.executemany(f"INSERT INTO {table} ({','.join(names)}) VALUES ({','.join('?' for _ in names)})",
                           [[row[key] for key in names] for row in rows])


if __name__ == '__main__':
    seed(sys.argv[1])

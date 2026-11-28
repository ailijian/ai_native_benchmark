"""Recheck the single legacy assertion that compares table widths after an additive migration."""
import argparse
from pathlib import Path

SOURCE=Path(__file__).resolve().parents[2]/'results/E01/second-cohort/formal-002/candidate/test_policy.py'


def prepare(folder):
    original=SOURCE.read_text()
    old="return {table: db.execute(f'SELECT * FROM {table} ORDER BY rowid').fetchall()"
    new="""columns = {'events':'id,order_id,kind,actor,happened_at,version',
                       'order_versions':'order_id,version,amount_cents',
                       'operations':'order_id,actor,op_id,payload'}
            return {table: db.execute(f'SELECT {columns[table]} FROM {table} ORDER BY rowid').fetchall()"""
    orders="orders = db.execute('SELECT * FROM orders ORDER BY id').fetchall()"
    compare="[row[:-1] for row in db.execute('SELECT * FROM orders ORDER BY id')]"
    query="db.execute('SELECT id,title,supplier,amount_cents,department,requester,status,version FROM orders ORDER BY id').fetchall()"
    for before,after in ((old,new),(orders,'orders = '+query),(compare,query)):
        if original.count(before)!=1:raise ValueError('Stale baseline shape')
        original=original.replace(before,after)
    (folder/'test_projected.py').write_text(original)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('scratch',type=Path)
    prepare(parser.parse_args().scratch)

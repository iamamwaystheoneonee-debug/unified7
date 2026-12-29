"""Offline only. Never extract archive paths or print row contents."""
import json, pathlib, sqlite3, sys, tarfile, re
from decimal import Decimal

def require(ok):
    if not ok:
        raise ValueError('invalid evidence')

def unique(items):
    obj = dict(items)
    require(len(items) == len(obj))
    return obj

def parse(raw):
    def number(s):
        n = Decimal(s)
        require(n.is_finite() and Decimal(str(float(n))) == n)
        require(n != n.to_integral_value() or abs(n) <= 9007199254740991)
        return n
    return json.loads(raw, object_pairs_hook=unique, parse_int=number,
                      parse_float=number, parse_constant=number)

def same(a,b):
    return json.dumps(a, sort_keys=True, default=lambda x: float(x)) == json.dumps(b, sort_keys=True, default=lambda x: float(x))

def main(root):
    raw = (root/'database-dec02.json').read_bytes()
    a, b = parse(raw), parse((root/'database-dec07.json').read_bytes())
    for data in (a,b):
        for k,n in dict(users=1,wallets=1,accounts=3,assets=3389,transactions=0,auditLogs=0).items():
            require(isinstance(data[k],list) and len(data[k]) == n)
        require(data.get('owner') and data['users'][0].get('id'))
        require(data['users'][0]['id'] == data['wallets'][0].get('userId'))
    require(same({k:v for k,v in a.items() if k!='accounts'}, {k:v for k,v in b.items() if k!='accounts'}))
    print('Non-account sections match. Wallet owner link OK.')
    fields = {'available_minor','reserved_minor','settled_minor'}
    for i,(x,y) in enumerate(zip(a['accounts'],b['accounts'])):
        require(x.keys()==y.keys())
        changed = {k for k in x if not same(x[k],y[k])}
        require(changed == [{'available_minor','reserved_minor'},set(),{'available_minor','settled_minor'}][i])
        if changed:
            def minor(v):
                require(re.fullmatch(r'-?[0-9]+',str(v)))
                return int(v)
            delta = [minor(y[k])-minor(x[k]) for k in changed]
            print('Account',i,'changed fields offset:',sum(delta)==0)
    with tarfile.open(root/'ledger-dec02.tar.gz','r:gz') as t:
        def read(name):
            matches = [m for m in t if m.name == name]
            require(len(matches)==1 and matches[0].isfile() and matches[0].size < 16000000)
            return t.extractfile(matches[0]).read()
        archived = read('src/db/database.json')
        print('Archive Dec02 byte match:',archived==raw,'logical match:',same(parse(archived),a))
        require(same(parse(archived),a))
        snapshot = parse(read('unified7-live-snapshot.json'))
        for key in ('accounts','owner','wallets','assets','transactions'):
            if isinstance(snapshot,dict) and key in snapshot:
                print('Snapshot',key,'matches Dec02/Dec07:',same(snapshot[key],a[key]),same(snapshot[key],b[key]))
        if not isinstance(snapshot,dict) or 'accounts' not in snapshot:
            print('No top-level snapshot accounts for direct comparison.')
        vault = read('sovereigns_interbank_vault.db')
    require(vault.startswith(b'SQLite format 3'+bytes([0])))
    if not hasattr(sqlite3.Connection,'deserialize'):
        sys.exit('STOP: Python 3.11+ with SQLite deserialize required.')
    with sqlite3.connect(':memory:') as db:
        db.deserialize(vault)
        db.execute('PRAGMA trusted_schema=OFF')
        db.execute('PRAGMA query_only=ON')
        require(db.execute('PRAGMA integrity_check').fetchall()==[('ok',)])
        print('SQLite integrity OK. Foreign key violations:',len(db.execute('PRAGMA foreign_key_check').fetchall()))
        require(not db.execute('PRAGMA foreign_key_check').fetchone())
        for idx,(name,sql) in enumerate(db.execute("SELECT name,sql FROM sqlite_schema WHERE type='table' ORDER BY name")):
            if not sql or 'VIRTUAL' in sql.upper() or name.startswith('sqlite_'): continue
            table = '"' + name.replace('"','""') + '"'
            cols = {row[1] for row in db.execute('PRAGMA table_info('+table+')')}
            print('Vault table',idx,'rows',db.execute('SELECT count(*) FROM '+table).fetchone()[0],
                  'recognized fields',sorted(cols & (fields | {'id','account_id','currency','asset','amount','timestamp','status','reference','provider','balance'})))
            if fields <= cols:
                for ident in ('account_id','id'):
                    if ident not in cols or not all(ident in x for x in a['accounts']): continue
                    for i,x in enumerate(a['accounts']):
                        rows = db.execute('SELECT available_minor,reserved_minor,settled_minor FROM '+table+' WHERE "'+ident+'"=? LIMIT 2',(str(x[ident]),)).fetchall()
                        if len(rows)==1 and fields <= x.keys():
                            print('ID-only lead, verify provider and currency separately',i,'matches Dec02/Dec07:',*[all(str(v)==str(d['accounts'][i][k]) for k,v in zip(('available_minor','reserved_minor','settled_minor'),rows[0])) for d in (a,b)])
    print('Evidence only. No authority selected.')

try:
    main(pathlib.Path(sys.argv[1]))
except Exception as error:
    sys.exit('STOP: evidence check incomplete at line %d (%s)' % (error.__traceback__.tb_next.tb_lineno if error.__traceback__.tb_next else 0,type(error).__name__))

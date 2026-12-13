"""Read-only. No balances, provider references, addresses or receipt bodies in output."""
import json, pathlib, re, subprocess, sys, tarfile
from decimal import Decimal

def parse(raw):
    return json.loads(raw, parse_float=Decimal)

def integer(v):
    if not re.fullmatch(r'-?[0-9]+', str(v)):
        raise ValueError()
    return int(v)

def walk(x):
    if isinstance(x, dict):
        yield x
        for v in x.values():
            yield from walk(v)
    elif isinstance(x, list):
        for v in x:
            yield from walk(v)

def run():
    root, repo = map(pathlib.Path, sys.argv[1:3])
    a,b = [parse((root/('database-dec'+d+'.json')).read_bytes())['accounts'][2] for d in ('02','07')]
    da,ds = [integer(b[k])-integer(a[k]) for k in ('available_minor','settled_minor')]
    if not da or not ds:
        raise ValueError()
    print('Available/settled directions:', *['increase' if d>0 else 'decrease' for d in (da,ds)])
    print('Equal signed deltas:', da==ds, 'unchanged settled minus available:', ds-da==0)
    print('Reserved unchanged:', a.get('reserved_minor')==b.get('reserved_minor'))
    keys = ('id','account_id','accountId','currency','currency_code','asset','asset_id','asset_symbol','provider')
    print('Available identity dimensions:', [k for k in keys if a.get(k) is not None])
    def value(x, fields):
        return next((str(x[k]) for k in fields if x.get(k) not in (None,'')),None)
    ident = value(a,('account_id','accountId','id'))
    unit = value(a,('currency','currency_code','asset','asset_id','asset_symbol'))
    provider = value(a,('provider',))
    def examine(data,label):
        related = units = links = amounts = confirmed = old = new = 0
        for x in walk(data):
            if not ident or value(x,('account_id','accountId','id')) != ident:
                continue
            related += 1
            if not unit or unit!=value(x,('currency','currency_code','asset','asset_id','asset_symbol')):
                continue
            units += 1
            if all(k in x for k in ('available_minor','settled_minor')):
                for idx,snapshot in enumerate((a,b)):
                    if all(str(x[k])==str(snapshot[k]) for k in ('available_minor','settled_minor')):
                        old += idx==0
                        new += idx==1
            if not provider or x.get('provider')!=provider:
                continue
            links += 1
            amount = value(x,('amount_minor','net_minor','amountMinor'))
            if not amount or not re.fullmatch(r'-?[0-9]+', amount) or abs(int(amount))!=abs(ds):
                continue
            amounts += 1
            if value(x,('provider_reference','provider_transaction_id','transfer_id')) and str(x.get('status','')).lower() in ('completed','settled','succeeded'):
                confirmed += 1
        print(label,'ID/unit/provider/magnitude/status+reference leads:',related,units,links,amounts,confirmed,'balance-pair matches Dec02/07:',old,new)
    with tarfile.open(root/'ledger-dec02.tar.gz','r:gz') as t:
        examine(parse(t.extractfile('unified7-live-snapshot.json').read()),'Nested snapshot')
    receipts = root/'provider-receipts'
    files = sorted(p for p in receipts.glob('*.json') if p.is_file() and not p.is_symlink())
    print('Optional private provider JSON files:',len(files))
    for i,p in enumerate(files):
        examine(parse(p.read_bytes()),'Receipt file '+str(i))
    # Include deleted source and local-only commits. Never print source lines.
    git = ['git','-C',str(repo),'--no-pager']
    print('Shallow history:',subprocess.check_output(git+['rev-parse','--is-shallow-repository'],text=True).strip())
    args = ['log','--all','--reflog','--no-ext-diff','--no-textconv','--no-renames','--format=commit %h %cs','-G','available_minor|settled_minor|availableMinor|settledMinor','-p','-U0','--','*.ts','*.tsx','*.js','*.cjs','*.mjs','*.py','*.sql','*.sh','*.go','*.rs']
    result = subprocess.run(git+args,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,check=True)
    hits = {}
    commit = None
    for line in result.stdout.decode(errors='replace').splitlines():
        if re.fullmatch(r'commit [0-9a-f]+ [0-9-]+',line):
            commit = line
        elif commit and line.startswith(('+','-')) and re.search(r'(available|settled)(_minor|Minor)',line):
            kind = 'assignment-like' if re.search(r'(?<![<>=!])=(?!=|>)|increment|decrement|UPDATE ',line) else 'reference'
            hits.setdefault(commit,set()).add(('added ' if line[0]=='+' else 'removed ')+kind)
    print('Matching history commits:',len(hits))
    for c,kinds in list(hits.items())[:40]:
        print(c,sorted(kinds))
    print('Leads only. Check provider authenticity, dates, direction, currency, fees and reversals before reconciliation.')

try:
    run()
except Exception as e:
    sys.exit('Account 2 evidence incomplete: '+type(e).__name__)

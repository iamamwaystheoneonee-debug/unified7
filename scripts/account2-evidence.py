"""Offline Account 2 correlation. Print classifications only, never financial values."""
import json, pathlib, re, subprocess, sys, tarfile
from decimal import Decimal
from collections import Counter

def parse(raw):
    def unique(pairs):
        obj = dict(pairs)
        if len(obj)!=len(pairs):
            raise ValueError()
        return obj
    return json.loads(raw, parse_float=Decimal, object_pairs_hook=unique)

def minor(v):
    if not re.fullmatch(r'-?[0-9]+',str(v)):
        raise ValueError()
    return int(v)

def walk(x):
    if isinstance(x,dict):
        yield x
        for v in x.values():
            yield from walk(v)
    elif isinstance(x,list):
        for v in x:
            yield from walk(v)

def currency(x):
    return str(x.get('currency') or '').strip().upper()

def shape(x):
    return sorted((k,type(v).__name__) for k,v in x.items())

def fixed(x):
    return {k:v for k,v in x.items() if k not in ('available_minor','reserved_minor','settled_minor')}

def compare(base, later, evidence):
    a,b = base['accounts'],later['accounts']
    unit = currency(a[2])
    if not unit or fixed(a[2])!=fixed(b[2]):
        raise ValueError()
    delta = minor(b[2]['settled_minor'])-minor(a[2]['settled_minor'])
    unique = all(sum(currency(x)==unit for x in rows)==1 for rows in (a,b))
    result = Counter()
    result['unique source currency'] = int(unique)
    refs = Counter()
    for obj in walk(evidence):
        rows = obj.get('accounts')
        context = False
        if isinstance(rows,list) and all(isinstance(x,dict) for x in rows):
            matches = [i for i,x in enumerate(rows) if currency(x)==unit]
            if not matches:
                continue
            layout = len(rows)==len(a) and all(shape(x)==shape(y) and fixed(x)==fixed(y) for x,y in zip(rows,a))
            if matches!=[2] or not layout or not unique:
                result['ambiguous/reordered account groups']+=1
                continue
            context = True
            result['position + currency + structure candidates']+=1
            for label,src in [('Dec02',a),('Dec07',b)]:
                if rows[2]==src[2]:
                    result[label+' complete row matches']+=1
        for collection in ('transactions','postings','entries','receipts','adjustments','transfers'):
            items = obj.get(collection)
            if not isinstance(items,list):
                continue
            for t in items:
                if not isinstance(t,dict) or currency(t)!=unit:
                    continue
                pos = t.get('account_index',t.get('accountIndex'))
                if pos is not None and str(pos)!='2':
                    continue
                amounts = [minor(t[k]) for k in ('amount_minor','net_minor','amountMinor') if k in t and re.fullmatch(r'-?[0-9]+',str(t[k]))]
                if not amounts or abs(delta) not in map(abs,amounts):
                    continue
                if not context or not unique or len(set(amounts))!=1:
                    result['unlinked currency/magnitude leads']+=1
                    continue
                result['contextual amount leads']+=1
                status = str(t.get('status','')).lower()
                kind = str(t.get('type',t.get('direction',''))).lower()
                if kind in ('adjustment','manual','manual_adjustment') or collection=='adjustments':
                    result['adjustment leads']+=1
                if status in ('reversed','refunded','void','cancelled'):
                    result['reversal leads']+=1
                ref = t.get('provider_reference') or t.get('provider_transaction_id')
                provider = t.get('provider')
                if not (provider and ref and t.get('timestamp') and status in ('posted','settled','completed','succeeded') and kind in ('credit','deposit','inbound') and amounts[0]==delta):
                    continue
                result['dated credit leads with reference']+=1
                # Never count mirrored representations in different collections as duplicate postings.
                refs[(id(obj),collection,str(provider),str(ref))]+=1
    result['repeated references within one collection'] = sum(n>1 for n in refs.values())
    return dict(result)

def history(repo):
    pattern = r'available_minor|settled_minor|availableMinor|settledMinor|[Cc]redit|[Ss]ettl|[Aa]djustment|[Rr]eversal|[Ii]dempoten'
    args = ['git','-C',str(repo),'--no-pager','log','--all','--reflog','--full-history','--diff-merges=first-parent','--no-ext-diff','--no-textconv','--no-renames','--format=commit %h %cs','-G',pattern,'-p','-U0','--','*.ts','*.tsx','*.js','*.cjs','*.mjs','*.py','*.sql','*.sh','*.go','*.rs','*.php','*.java','*.kt','*.rb',':(exclude)scripts/test-*',':(exclude)**/*.test.*',':(exclude)scripts/*evidence.py',':(exclude)**/node_modules/**',':(exclude)dist/**']
    hits = {}
    commit = None
    with subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as proc:
        for raw in proc.stdout:
            line = raw.decode(errors='replace').rstrip()
            if re.fullmatch(r'commit [0-9a-f]+ [0-9-]+',line):
                commit = line
            elif commit and line.startswith(('+','-')) and not line.startswith(('+++','---')):
                if re.search(r'(available|settled)(_minor|Minor)',line):
                    label = 'direct field reference'
                elif re.search(pattern,line) and re.search(r'balance|wallet|account|post(ing)?|ledger|transaction|increment|decrement|update|insert',line,re.I):
                    label = 'related path'
                else:
                    continue
                hits.setdefault(commit,set()).add(('removed ' if line[0]=='-' else 'added ')+label)
        if proc.wait():
            raise RuntimeError()
    direct = [c for c in hits if any('direct' in k for k in hits[c])]
    period = [c for c in hits if '2026-12-01'<=c.split()[-1]<='2026-12-08' and c not in direct]
    print('Direct source / related interval / total candidate commits:',len(direct),len(period),len(hits))
    for c in direct+period[:24]:
        print(c,sorted(hits[c]))

def historical_blobs(repo,a,b):
    git = ['git','-C',str(repo),'--no-pager']
    def call(*args):
        return subprocess.check_output(git+list(args),stderr=subprocess.DEVNULL)
    seen = set()
    skipped = 0
    raw = call('rev-list','--objects','--all','--reflog','--','*database*.json','*ledger*.json','*snapshot*.json','*account*.json','*transaction*.json','*receipt*.json')
    for line in raw.splitlines():
        oid,_,name = line.partition(b' ')
        if not name.endswith(b'.json') or oid in seen or not re.fullmatch(rb'[a-f0-9]{40,64}',oid):
            continue
        if re.search(rb'(^|/)(node_modules|dist|fixtures|tests?)/',name):
            continue
        seen.add(oid)
        if int(call('cat-file','-s',oid))>16000000:
            skipped+=1
            continue
        try:
            record = parse(call('cat-file','blob',oid))
        except (ValueError,UnicodeError):
            skipped+=1
            continue
        if isinstance(record,list):
            record = {'entries':record}
        report = compare(a,b,record)
        if any(n for k,n in report.items() if k!='unique source currency'):
            print('Historical blob lead',oid[:12].decode(),report)
    print('Historical JSON objects considered / skipped:',len(seen),skipped)

def main():
    root,repo = map(pathlib.Path,sys.argv[1:3])
    a,b = [parse((root/('database-dec'+d+'.json')).read_bytes()) for d in ('02','07')]
    for label,doc in [('Dec02',a),('Dec07',b)]:
        print(label,'contextual amount leads',compare(a,b,doc).get('contextual amount leads',0))
    with tarfile.open(root/'ledger-dec02.tar.gz','r:gz') as t:
        snap = parse(t.extractfile('unified7-live-snapshot.json').read())
        print('Nested snapshot',compare(a,b,snap))
    for folder in ('historical-records','provider-receipts'):
        directory = root/folder
        if directory.is_symlink():
            raise ValueError()
        files = sorted(p for p in directory.glob('*.json') if p.is_file() and not p.is_symlink())
        for i,p in enumerate(files):
            record = parse(p.read_bytes())
            if folder=='provider-receipts':
                record = {'receipts':record if isinstance(record,list) else [record]}
            print(folder,i,compare(a,b,record))
    historical_blobs(repo,a,b)
    history(repo)
    print('No authority selected. References and amounts are leads only.')

if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        sys.exit('Account 2 evidence incomplete: '+type(exc).__name__)

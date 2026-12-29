"""Synthetic correlation and deleted-history regression tests."""
import copy, pathlib, runpy, subprocess, tempfile, json, io, contextlib
m = runpy.run_path(str(pathlib.Path(__file__).with_name('account2-evidence.py')))
compare = m['compare']
a = {'accounts':[dict(currency=c,available_minor=0,settled_minor=0,reserved_minor=0) for c in ('AAA','BBB','CCC')]}
b = copy.deepcopy(a)
b['accounts'][2].update(available_minor=7,settled_minor=7)
credit = dict(currency='CCC',amount_minor=7,status='settled',provider='fixture',provider_reference='private-fixture',type='credit',timestamp=1)
doc = dict(accounts=b['accounts'],transactions=[credit,credit])
report = compare(a,b,doc)
assert report['Dec07 complete row matches']==1
assert report['repeated references within one collection']==1
assert report['dated credit leads with reference']==2
assert 'private-fixture' not in str(report)
assert compare(a,b,{'receipts':[credit]})['unlinked currency/magnitude leads']==1
for rows in (list(reversed(b['accounts'])),[b['accounts'][2]]*3,b['accounts'][:2]+[dict(b['accounts'][2],extra=True)]):
    assert compare(a,b,dict(accounts=rows,transactions=[credit]))['ambiguous/reordered account groups']==1
for updated,key in [({'type':'manual'},'adjustment leads'),({'status':'reversed'},'reversal leads')]:
    result = compare(a,b,dict(accounts=b['accounts'],transactions=[dict(credit,**updated)]))
    assert result[key]==1 and 'dated credit leads with reference' not in result
with tempfile.TemporaryDirectory() as folder:
    def git(*args):
        subprocess.run(['git','-C',folder,'-c','user.name=Fixture','-c','user.email=test@example.invalid',*args],check=True,stdout=subprocess.DEVNULL)
    git('init','-q')
    root = pathlib.Path(folder)
    (root/'database.json').write_text(json.dumps(doc))
    (root/'writer.py').write_text("account['settled_minor'] += delta\n")
    git('add','.')
    git('commit','-qm','fixture')
    git('rm','-q','writer.py','database.json')
    git('commit','-qm','remove')
    log = io.StringIO()
    with contextlib.redirect_stdout(log):
        m['historical_blobs'](root,a,b)
        m['history'](root)
    assert 'removed direct field reference' in log.getvalue()
    assert 'Historical blob lead' in log.getvalue()
    assert 'private-fixture' not in log.getvalue()
print('Account 2 synthetic evidence tests passed')

from pathlib import Path
import json, gzip, shutil
site=Path('site')
store=Path('records')
meta=json.loads((store/'meta.json').read_text(encoding='utf8'))
for kind in ('stock','etf'):
    (site/kind).mkdir(parents=True,exist_ok=True)
    for date,d in meta[kind].items():
        def load(suffix):
            return json.loads(gzip.decompress((store/kind/(date+suffix)).read_bytes()))
        rows=load('.gz')
        ret=load('.ret')
        assert len(rows)==len(ret)==d['n']
        for r,v in zip(rows,ret):r.extend(v)
        (site/kind/(date+'.json')).write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')),encoding='utf8')
shutil.copyfile(store/'meta.json',site/'meta.json')
for fn in ('index.html','screen.css','screen.js'):
    shutil.copyfile(fn,site/fn)


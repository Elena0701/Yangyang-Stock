"""Create daily snapshots, backfill 60 sessions and evaluate only on exchange dates."""
from pathlib import Path
from datetime import datetime,timezone,timedelta
import math,json,gzip,os,re,shutil
from history_engine import analyze

DAYS=(1,3,5,10)
site=Path('site')
store=Path('records')
folder=Path('report')/Path('session.txt').read_text().strip()
date=folder.name
def read(p):
    return json.loads(p.read_text(encoding='utf8'))
def dumps(obj):
    return json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False)
def pack(path,data):
    path.write_bytes(gzip.compress(dumps(data).encode(),compresslevel=3,mtime=0))
def unpack(path):
    return json.loads(gzip.decompress(path.read_bytes()))
def valid(d):
    dates=d['dates']
    keys=['open','high','low','close','volume']
    return (len(dates)>=250 and dates==sorted(set(dates)) and dates[-1]==date
        and all(len(d[k])==len(dates) and all(math.isfinite(x) for x in d[k]) for k in keys)
        and all(0<l<=min(o,c)<=max(o,c)<=h and v>=0 for o,h,l,c,v in zip(*(d[k] for k in keys)))
        and d['volume'][-1]>0)
def strategies(r):
    a,b,x=r[12]==255,r[13]==31,bool(r[11])
    return (a,b,x,(a or b) and x, bool(r[16]))
def stats(rows,returns):
    result=[[[0,0,0,0] for _ in DAYS] for _ in range(5)]
    for row,ret in zip(rows,returns,strict=True):
        for k,flag in enumerate(strategies(row)):
            if not flag:continue
            for t,v in enumerate(ret):
                c=result[k][t]
                c[0]+=1
                if v is not None:
                    c[1]+=1
                    c[2]+=int(v>0)
                    c[3]+=v
    for a in result:
        for c in a:c[3]=round(c[3],7)
    return result
def forward(prices,signal,targets,prior):
    base=prices.get(signal)
    return [None if not day else (round(100*(prices[day]/base-1),8)
            if base and prices.get(day) else prior[i]) for i,day in enumerate(targets)]

calendar=read(folder/'calendar.json')
assert len(calendar)>=70 and calendar==sorted(set(calendar)) and calendar[-1]==date
site.mkdir(exist_ok=True)
store.mkdir(exist_ok=True)
meta={'asof':date,'time':datetime.now(timezone(timedelta(hours=8))).strftime('%Y-%m-%d %H:%M')}
def run(kind,src,scope):
    root=store/kind
    target=site/kind
    for p in (root,target):p.mkdir(exist_ok=True)
    index=root/'index.json'
    days=read(index) if index.exists() else {}
    if days and max(days)>date:raise RuntimeError('Refusing a stale snapshot')
    universe=read(folder/scope)
    items=read(folder/src)
    data={k:d for k,d in items.items() if valid(d) and re.fullmatch('(sh|sz|bj)[0-9]{6} .+',k)}
    if len(data)<len(universe)*(.80 if kind=='stock' else .40) or not data:
        raise ValueError('Insufficient coverage '+kind+' '+str(len(data)))
    print(kind,'listed',len(universe),'valid',len(data),flush=True)
    new={day:[] for day in calendar[-60:] if day not in days or day==date}
    prices={}
    for name,d in sorted(data.items()):
        c=d['close']
        rows=analyze(name,d)
        prices[name[:8]]={day:x for day,x,v in zip(d['dates'],c,d['volume']) if v>0}
        for i,day in enumerate(d['dates']):
            if day not in new or not rows[i]:continue
            row=rows[i]
            row[15]=round(sum(c[i-19:i+1])/20,3)
            # 精确值判断放量突破，不计入当日高点。
            row.append(int(c[i]>max(d['high'][i-20:i]) and d['volume'][i]>=1.5*sum(d['volume'][i-5:i])/5))
            new[day].append((row,i))
    for day,entries in new.items():
        rows=[]
        for r,i in entries:
            r[14]=[round(x*1000) for x in data[r[0]]['close'][i-59:i+1]]
            rows.append(r)
        if not rows:raise ValueError('Empty '+day)
        if day==date and day in days and days[day]['n']>len(rows):continue
        pack(root/(day+'.gz'),rows)
        days[day]={'n':len(rows),'total':len(universe),'replay':day!=date}
        entries.clear()
    for day in sorted(days)[-250:]:
        info=days[day]
        rows=unpack(root/(day+'.gz'))
        f=root/(day+'.ret')
        returns=unpack(f) if f.exists() else [[None]*4 for _ in rows]
        if day==date:returns=[[None]*4 for _ in rows]
        if day in calendar and (day in new or day>=calendar[-12] or not all(info.get('targets',[]))):
            idx=calendar.index(day)
            targets=[calendar[idx+h] if idx+h<len(calendar) else None for h in DAYS]
            returns=[forward(prices.get(r[0][:8],{}),day,targets,prev)
                     for r,prev in zip(rows,returns,strict=True)]
            info['targets']=targets
            info['stats']=stats(rows,returns)
            pack(f,returns)
        assert len(rows)==info['n']==len(returns)
        for r,v in zip(rows,returns):r.extend(v)
        (target/(day+'.json')).write_text(dumps(rows),encoding='utf8')
    index.write_text(dumps(days),encoding='utf8')
    meta[kind]={k:days[k] for k in sorted(days)[-250:]}
    print(kind,len(meta[kind]),'sessions, latest',days[date]['n'],flush=True)

run('stock','sample.json','scope.json')
run('etf','etf.json','etf_scope.json')
(site/'meta.json').write_text(dumps(meta),encoding='utf8')
for filename in ['index.html','screen.js','screen.css']:
    if Path(filename).exists():shutil.copyfile(filename,site/filename)
if 'GITHUB_STEP_SUMMARY' in os.environ:
    with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as f:
        print(date,'Stock',meta['stock'][date]['n'],'ETF',meta['etf'][date]['n'],file=f)


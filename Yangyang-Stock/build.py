from pathlib import Path
import sys,json,subprocess
folder=Path('report')/Path('session.txt').read_text().strip()
def read(n):return json.loads((folder/n).read_text(encoding='utf8'))
data=read('sample.json')

import signals
import math
def valid(d):
 keys=['open','high','low','close','volume']
 dates=d['dates']
 return (len(dates)>=250 and dates==sorted(set(dates)) and dates[-1]==folder.name
  and all(len(d[k])==len(dates) and all(math.isfinite(x) for x in d[k]) for k in keys)
  and all(0<l<=min(o,c)<=max(o,c)<=h and v>=0 for o,h,l,c,v in zip(*(d[k] for k in keys))) and d['volume'][-1]>0)
c={name:d for name,d in data.items() if valid(d)}
if not c or len(c)<len(read('scope.json'))*.8:raise ValueError('有效样本不足')
(folder/'candidates.json').write_text(json.dumps(c,ensure_ascii=False),encoding='utf8')
(folder/'result.json').write_text(json.dumps([signals.analyze_one(k,d) for k,d in c.items()],ensure_ascii=False),encoding='utf8')
rs=read('result.json')
from pathlib import Path
import json,os,statistics,datetime
os.chdir(Path(__file__).resolve().parent)
reports={}
for f in sorted(Path('report').glob('????-??-??/result.json'),reverse=True):
 def read(k):return json.loads((f.parent/(k+'.json')).read_text(encoding='utf8'))
 data=read('candidates')
 rows=[]
 for r in read('result'):
  d=data[r['name']]
  assert r['date']==f.parent.name
  c=d['close']
  v=d['volume']
  avg=sum(v[-6:-1])/5
  if not avg:continue
  rows.append([r['name'],r['close'],r['chg_pct'],r['J_today'],r['J_yesterday'],round(r['vol_rank_250']*100,2),r['amp_pct'],round(v[-1]/avg,2),round((c[-1]/c[-6]-1)*100,2),round((c[-1]/c[-21]-1)*100,2),round((c[-1]/max(c[-20:])-1)*100,2),int(r['brick_XG']),*[int(''.join(str(int(b)) for b in r[k+'_conds'].values()),2) for k in ['B1','B2']], [round(x*100) for x in c[-60:]],round(sum(c[-20:])/20,2)])
 reports[f.parent.name]=[len(read('scope')),rows]
assert reports and len(rows)>=0.8*len(read("scope"))
print(folder.name,len(rows), "valid stocks")
html=Path('template.html').read_text(encoding='utf-8-sig').replace('__DATA__',json.dumps(reports,ensure_ascii=False,separators=(',',':'),allow_nan=False).replace('<',r'\u003c')).replace('__TIME__',datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M'))
for path in [Path('site/index.html')]:
 path.parent.mkdir(exist_ok=True)
 temp=path.with_suffix('.tmp')
 temp.write_text(html,encoding='utf8')
 os.replace(temp,path)

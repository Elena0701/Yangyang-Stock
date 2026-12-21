import urllib.error,threading
stop=threading.Event()
import urllib.request as u,concurrent.futures as f,json,sys,pathlib,subprocess
P=pathlib.Path
import time,re,os,math
import signals
def get(url):
 for i in range(3):
  if i:time.sleep(i*1.5)
  try:return u.urlopen(u.Request(url,headers={'User-Agent':'Mozilla/5.0','Referer':'https://q.stock.sohu.com/'}),timeout=12).read()
  except urllib.error.HTTPError as e:
   if e.code in (403,429,501):
    stop.set()
    raise
   if i==2:raise
  except Exception:
   if i==2:raise
from datetime import datetime
from datetime import timedelta
from datetime import timezone
now=datetime.now(timezone(timedelta(hours=8)))
def history(symbol):
 url=f'https://q.stock.sohu.com/hisHq?code={symbol}&start={now-timedelta(days=600):%Y%m%d}&end={now:%Y%m%d}&order=D&period=d&rt=json'
 obj=json.loads(get(url).decode('gb18030'))[0]
 if obj.get('code',symbol)!=symbol or obj['status']!=0:raise ValueError(symbol)
 return obj['hq'][:320]
def bars(code):
 symbol='cn_'+code[2:]
 rows=cache.get(symbol)
 if not rows:rows=history(symbol)
 out=[]
 factor=1
 previous=None
 for r in rows:
  close=float(r[2])
  if previous is not None:factor*=previous/close
  if factor<=0:raise ValueError(code)
  out.append([r[0]]+[round(float(r[j])*factor,5) for j in (1,2,6,5)]+[float(r[7])])
  previous=round(close-float(r[3]),2)
 return out[::-1]
calendar=[r[0] for r in history('zs_000001')][::-1]
if now.hour<15:calendar=[d for d in calendar if d<now.date().isoformat()]
date=calendar[-1]
datetime.strptime(date,'%Y-%m-%d')
if os.getenv('GITHUB_EVENT_NAME')=='schedule' and (date!=now.date().isoformat() or now.hour<15):
 print('No current closing session',date)
 sys.exit(0)
now=datetime.fromisoformat(date)
folder=P('report')/date
folder.mkdir(parents=True,exist_ok=True)
(folder/'calendar.json').write_text(json.dumps(calendar))
base='https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.'
count=int(json.loads(get(base+'getHQNodeStockCount?node=hs_a')))
def page(p):
 return json.loads(get(base+f'getHQNodeData?page={p}&num=80&sort=symbol&asc=1&node=hs_a').decode('gbk'))
pool=f.ThreadPoolExecutor(4)
stocks={}
for a in pool.map(page,range(1,math.ceil(count/80)+1)):
 for r in a:
  if re.fullmatch('(sh|sz|bj)[0-9]{6}',r['symbol']):stocks[r['symbol']]=r['name']
if len(stocks)<max(4500,count*.99):raise ValueError('Incomplete universe')
print(date,count,len(stocks),flush=True)
eligible=[k for k,v in stocks.items() if 'ST' not in v.upper() and '退' not in v]
def fetch(code):
 if stop.is_set():return
 try:
  rows=bars(code)
  if len(rows)<250 or rows[-1][0]!=date or not all(a[0]<b[0] for a,b in zip(rows,rows[1:])):return
  data={k:[float(r[i]) if i else r[i] for r in rows] for i,k in enumerate(['dates','open','close','high','low','volume'])}
  return code+' '+stocks[code],data
 except urllib.error.HTTPError as e:
  if stop.is_set():raise RuntimeError(f"搜狐证券日线接口返回 HTTP {e.code}") from e
 except Exception: return
cache={}
def batch(symbols):
 if stop.is_set():return {}
 symbol=','.join(symbols)
 url=f'https://q.stock.sohu.com/hisHq?code={symbol}&start={now-timedelta(days=520):%Y%m%d}&end={now:%Y%m%d}&stat=1&order=D&period=d&callback=historySearchHandler&rt=json'
 out={}
 try:
  for a in json.loads(get(url).decode('gb18030')):
   if a.get('code') in symbols and a.get('status')==0:out[a['code']]=a['hq'][:320]
 except Exception:
  if stop.is_set():raise
 missing=[x for x in symbols if x not in out]
 if len(symbols)>1 and missing:
  mid=max(1,len(missing)//2)
  for group in [missing[:mid],missing[mid:]]:
   if group:out.update(batch(group))
 return out
codes=['cn_'+c[2:] for c in eligible]
jobs={pool.submit(batch,codes[i:i+20]):len(codes[i:i+20]) for i in range(0,len(codes),20)}
i=0
for job in f.as_completed(jobs):
 cache.update(job.result())
 i+=jobs[job]
 print(f'已处理 {i}/{len(codes)}  ({i/len(codes):.0%})',flush=True)
print('正在核验日线并补查缺失数据…',flush=True)
data=dict(x for x in pool.map(fetch,eligible) if x)
print('有效样本',len(data),'只',flush=True)
if not data or len(data)<len(eligible)*0.88:raise RuntimeError('有效日线覆盖不足，保留原报告')
(folder/'sample.json').write_text(json.dumps(data,ensure_ascii=False),encoding='utf8')
(folder/'scope.json').write_text(json.dumps(stocks,ensure_ascii=False),encoding='utf8')



cache.clear()
del data
import etfs
funds,etf=etfs.collect(get,now,date)
(folder/'etf.json').write_text(json.dumps(etf,ensure_ascii=False),encoding='utf8')
(folder/'etf_scope.json').write_text(json.dumps(funds,ensure_ascii=False),encoding='utf8')
P('session.txt').write_text(date)

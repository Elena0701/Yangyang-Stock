"""沪深场内 ETF。新浪证券目录，搜狐日线，按分厘精度校正除权。"""
import json
import math
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

BASE = "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center."
CACHE = {}
NODE = 'etf_hq_fund'

def universe(get):
    count = int(json.loads(get(BASE + 'getHQNodeStockCount?node=' + NODE)))
    def load(page):
        url = BASE + f'getHQNodeData?page={page}&num=80&sort=symbol&asc=1&node={NODE}'
        return json.loads(get(url).decode('gb18030'))
    stocks = {}
    with ThreadPoolExecutor(4) as pool:
        for page in pool.map(load, range(1, math.ceil(count / 80) + 1)):
            for item in page:
                code = item['symbol']
                if re.fullmatch(r'(sh5|sz1)[0-9]{5}', code):
                    stocks[code] = item['name']
    if len(stocks) < max(800, count * .97):
        raise ValueError(f'ETF list incomplete: {len(stocks)}/{count}')
    return stocks

def _batch(codes, get, now):
    group = {'cn_' + c[2:]: c for c in codes}
    url = (f"https://q.stock.sohu.com/hisHq?code={','.join(group)}"
           f"&start={now-timedelta(days=540):%Y%m%d}&end={now:%Y%m%d}"
           "&stat=1&order=D&period=d&callback=historySearchHandler&rt=json")
    results = {}
    try:
        for r in json.loads(get(url).decode('gb18030')):
            if r.get('code') in group and r.get('status') == 0 and r.get('hq'):
                results[group[r['code']]] = r['hq'][:320]
    except Exception as e:
        if getattr(e,'code',0) in (403,429,501):
            raise
    if len(codes) > 1:
        missing = [c for c in codes if c not in results]
        mid = max(1, len(missing)//2)
        for sub in (missing[:mid], missing[mid:]):
            if sub:
                results.update(_batch(sub, get, now))
    return results

def prefetch(codes, get, now):
    codes = list(codes)
    CACHE.clear()
    with ThreadPoolExecutor(4) as pool:
        groups = [codes[i:i+20] for i in range(0,len(codes),20)]
        for i, records in enumerate(pool.map(lambda g: _batch(g,get,now),groups),1):
            CACHE.update(records)
            if i % 10 == 0 or i == len(groups):
                print(f'ETF batches {i}/{len(groups)}, received {len(CACHE)}',flush=True)

def history(code, get, now):
    rows = CACHE.pop(code, None) or _batch([code],get,now).get(code,[])
    factor, previous = 1, None
    out = []
    for r in rows:
        close = float(r[2])
        if previous is not None:
            factor *= previous / close
        if factor <= 0 or not math.isfinite(factor):
            raise ValueError(code)
        out.append([r[0]] + [round(float(r[j]) * factor, 6) for j in (1,2,6,5)] + [float(r[7])])
        previous = round(close - float(r[3]), 3)
    return out[::-1]

def collect(get, now, date):
    stocks = universe(get)
    print('ETF universe', len(stocks),flush=True)
    prefetch(stocks, get, now)
    data = {}
    for code, name in stocks.items():
        try:
            rows = history(code, get, now)
            if len(rows)<250 or rows[-1][0]!=date or rows[-1][-1]<=0:
                continue
            if not all(a[0] < b[0] for a,b in zip(rows, rows[1:])):
                continue
            if not all(0<l<=min(o,c)<=max(o,c)<=h and v>=0 and math.isfinite(v+h) for _,o,c,h,l,v in rows):
                continue
            data[code+' '+name] = dict(zip(('dates','open','close','high','low','volume'),map(list,zip(*rows))))
        except (ValueError, IndexError, KeyError, TypeError, ZeroDivisionError):
            continue
    print('ETF valid',len(data),flush=True)
    if len(data) < len(stocks)*0.5:
        raise ValueError('Incomplete ETF sample')
    return stocks,data

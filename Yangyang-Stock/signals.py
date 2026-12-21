#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""A股每日智能选股 · 三信号精算引擎（纯标准库，无第三方依赖）

精确复刻通达信公式：B1（巨量低吸选股）、B2（超跌反转选股）、砖型图（择时）。
输入：JSON 文件，格式 {"股票名或代码": {"dates": [...], "open": [...], "high": [...],
      "low": [...], "close": [...], "volume": [...]}}  （按时间升序，前复权日线，>=300根）
用法：python3 signals.py candidates.json [--out result.json]

口径说明：
- B1 巨量：网传公式 COUNT(V<=V,N)/N 恒为1（bug），此处按设计意图实现为
  当日量在过去250日（含当日）中的分位 >= 0.95。
- B1 多方占优窗口：COUNT(...,10) 含当日共10根。
- 砖型图：值 = SMA(RSV4,4,1) + 双重SMA(RSV4,6,1) - 14，>0 才显示；
  XG = 今日值 > 昨日值 且 昨日值 <= 前日值（转红第一根）。
- SMA(X,N,M) 通达信口径：Y = (M*X + (N-M)*Y_prev)/N，初值取首个X。
- 一字板 HHV==LLV 时 RSV 记 50（防除零）。
"""
import json
import sys


def sma_tdx(xs, n, m):
    out = []
    prev = None
    for x in xs:
        prev = x if prev is None else (m * x + (n - m) * prev) / n
        out.append(prev)
    return out


def ema(xs, n):
    k = 2.0 / (n + 1)
    out = []
    prev = None
    for x in xs:
        prev = x if prev is None else x * k + prev * (1 - k)
        out.append(prev)
    return out


def ma(xs, n):
    out = []
    s = 0.0
    for i, x in enumerate(xs):
        s += x
        if i >= n:
            s -= xs[i - n]
        out.append(s / min(i + 1, n) if i + 1 >= n else None)
    return out


def hhv(xs, n):
    return [max(xs[max(0, i - n + 1):i + 1]) for i in range(len(xs))]


def llv(xs, n):
    return [min(xs[max(0, i - n + 1):i + 1]) for i in range(len(xs))]


def rsv_series(h, l, c, n):
    hs, ls = hhv(h, n), llv(l, n)
    out = []
    for i in range(len(c)):
        rng = hs[i] - ls[i]
        out.append((c[i] - ls[i]) / rng * 100 if rng > 1e-12 else 50.0)
    return out


def kdj(h, l, c):
    rsv = rsv_series(h, l, c, 9)
    k = sma_tdx(rsv, 3, 1)
    d = sma_tdx(k, 3, 1)
    j = [3 * k[i] - 2 * d[i] for i in range(len(c))]
    return k, d, j


def brick_series(h, l, c):
    """砖型图值序列（未截断的原始值 raw 与显示值 shown）"""
    rsv4 = rsv_series(h, l, c, 4)
    fast = sma_tdx(rsv4, 4, 1)          # SMA(RSV4,4,1)
    slow = sma_tdx(sma_tdx(rsv4, 6, 1), 6, 1)
    raw = [fast[i] + slow[i] - 14 for i in range(len(c))]
    shown = [v if v > 0 else 0.0 for v in raw]
    return raw, shown


def analyze_one(name, d):
    o, h, l, c, v = (d[k] for k in ("open", "high", "low", "close", "volume"))
    n = len(c)
    if n < 130:
        return {"name": name, "error": "K线不足130根，无法计算多空线(MA114)", "bars": n}
    i = n - 1
    k, dd, j = kdj(h, l, c)

    # ---- B2 ----
    chg = (c[i] / c[i - 1] - 1) * 100
    amp = (h[i] - l[i]) / c[i - 1] * 100
    b2_conds = {
        "昨J<13": j[i - 1] < 13,
        "今涨幅>3.96%": chg > 3.96,
        "今量>昨量": v[i] > v[i - 1],
        "今J<55": j[i] < 55,
        "昨H/昨C<1.2": h[i - 1] / c[i - 1] < 1.2,
    }
    b2 = all(b2_conds.values())

    # ---- B1 ----
    win = v[max(0, i - 249):i + 1]
    rankvol = sum(1 for x in win if x <= v[i]) / len(win)
    huge = rankvol >= 0.95
    m = 10
    up_cnt = dn_cnt = 0
    up_vol = dn_vol = 0.0
    for t in range(max(0, i - m + 1), i + 1):
        if c[t] > o[t]:
            up_cnt += 1
            up_vol += v[t]
        elif c[t] < o[t]:
            dn_cnt += 1
            dn_vol += v[t]
    short = ema(ema(c, 10), 10)
    mas = [ma(c, p) for p in (14, 28, 57, 114)]
    bull = sum(x[i] for x in mas) / 4
    trendok = short[i] > bull
    e12, e26 = ema(c, 12), ema(c, 26)
    dif = e12[i] - e26[i]
    b1_conds = {
        "巨量(250日95%分位)": huge,
        "阳线数>阴线数": up_cnt > dn_cnt,
        "阳量>阴量": up_vol > dn_vol,
        "短期趋势线>多空线": trendok,
        "J<13": j[i] < 13,
        "DIF>0": dif > 0,
        "涨幅在±2%内": -2 <= chg <= 2,
        "振幅<=7%": amp <= 7,
    }
    b1 = all(b1_conds.values())

    # ---- 砖型图 ----
    raw, shown = brick_series(h, l, c)
    rising = shown[i] > shown[i - 1]
    prev_rising = shown[i - 1] > shown[i - 2]
    brick_xg = rising and not prev_rising
    brick_state = "红(持有)" if rising else ("绿(观望)" if shown[i] < shown[i - 1] else "平")

    return {
        "name": name, "date": d.get("dates", [""] * n)[i], "close": round(c[i], 3),
        "chg_pct": round(chg, 2), "amp_pct": round(amp, 2),
        "J_today": round(j[i], 2), "J_yesterday": round(j[i - 1], 2),
        "vol_rank_250": round(rankvol, 4),
        "B1": b1, "B1_conds": b1_conds,
        "B2": b2, "B2_conds": b2_conds,
        "brick_value": round(shown[i], 2), "brick_state": brick_state, "brick_XG": brick_xg,
    }


def main():
    if len(sys.argv) < 2:
        print("用法: python3 signals.py candidates.json [--out result.json]")
        sys.exit(1)
    with open(sys.argv[1], encoding="utf-8") as f:
        data = json.load(f)
    results = [analyze_one(name, d) for name, d in data.items()]
    out_path = None
    if "--out" in sys.argv:
        out_path = sys.argv[sys.argv.index("--out") + 1]
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(results, f, ensure_ascii=False, indent=2)
    b1_hits = [r["name"] for r in results if r.get("B1")]
    b2_hits = [r["name"] for r in results if r.get("B2")]
    xg_hits = [r["name"] for r in results if r.get("brick_XG")]
    summary = {"total": len(results), "B1_hits": b1_hits, "B2_hits": b2_hits,
               "brick_XG_hits": xg_hits, "out": out_path}
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    for r in results:
        if "error" in r:
            print(f"[跳过] {r['name']}: {r['error']}")
            continue
        flags = "".join(["[B1]" if r["B1"] else "", "[B2]" if r["B2"] else "",
                         "[砖XG]" if r["brick_XG"] else ""])
        fail_b2 = [k for k, ok in r["B2_conds"].items() if not ok]
        print(f"{r['name']} {r['date']} 收{r['close']} 涨{r['chg_pct']}% "
              f"J={r['J_today']} 量分位={r['vol_rank_250']} 砖={r['brick_state']}"
              f"({r['brick_value']}) {flags or '[无信号]'}"
              + (f" B2未过:{','.join(fail_b2)}" if fail_b2 and not r["B2"] else ""))


if __name__ == "__main__":
    main()
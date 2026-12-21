"""按时间升序批量计算信号，保留原看板的列号和判定精度。"""

from bisect import bisect_left, bisect_right, insort

import signals


def analyze(name, d):
    """返回与 dates 等长的列表。输入为已校验、按日期升序的日线。

    不足 250 根、当日无交易或前五日均量为零时返回 None。
    每日记录的第 14 号位留给展示端绑定走势，避免重复存储收盘序列。
    """
    n = len(d["dates"])
    rows = [None] * n
    if n < 250:
        return rows
    o, h, low, c, v = (d[k] for k in ("open", "high", "low", "close", "volume"))
    if not all(len(xs) == n for xs in (o, h, low, c, v)):
        raise ValueError(f"{name} 的日线列长度不一致")

    # 所有指标均由前向递推或后向窗口生成。只算一次，不逐日重算整个前缀。
    j = signals.kdj(h, low, c)[2]
    brick = signals.brick_series(h, low, c)[1]
    short = signals.ema(signals.ema(c, 10), 10)
    e12, e26 = signals.ema(c, 12), signals.ema(c, 26)
    mas = [signals.ma(c, p) for p in (14, 28, 57, 114)]
    window = sorted(v[:249])

    for i in range(249, n):
        # 固定 250 根窗口，重复成交量计入“小于或等于当日量”的全部次数。
        if i >= 250:
            window.pop(bisect_left(window, v[i - 250]))
        insort(window, v[i])
        avg = sum(v[i - 5:i]) / 5
        if v[i] <= 0 or avg <= 0:
            continue
        rank = bisect_right(window, v[i]) / 250
        change = (c[i] / c[i - 1] - 1) * 100
        amplitude = (h[i] - low[i]) / c[i - 1] * 100
        up = down = 0
        up_vol = down_vol = 0.0
        for t in range(i - 9, i + 1):
            if c[t] > o[t]:
                up += 1
                up_vol += v[t]
            elif c[t] < o[t]:
                down += 1
                down_vol += v[t]

        # 位序与 signals.analyze_one 的条件字典一致，最高位是第一项。
        b1 = (
            ((rank >= 0.95) << 7)
            | ((up > down) << 6)
            | ((up_vol > down_vol) << 5)
            | ((short[i] > sum(x[i] for x in mas) / 4) << 4)
            | ((j[i] < 13) << 3)
            | ((e12[i] - e26[i] > 0) << 2)
            | ((-2 <= change <= 2) << 1)
            | (amplitude <= 7)
        )
        b2 = (
            ((j[i - 1] < 13) << 4)
            | ((change > 3.96) << 3)
            | ((v[i] > v[i - 1]) << 2)
            | ((j[i] < 55) << 1)
            | (h[i - 1] / c[i - 1] < 1.2)
        )
        xg = brick[i] > brick[i - 1] and brick[i - 1] <= brick[i - 2]
        last20 = c[i - 19:i + 1]
        rows[i] = [
            name, round(c[i], 3), round(change, 2), round(j[i], 2), round(j[i - 1], 2),
            round(round(rank, 4) * 100, 2), round(amplitude, 2), round(v[i] / avg, 2),
            round((c[i] / c[i - 5] - 1) * 100, 2),
            round((c[i] / c[i - 20] - 1) * 100, 2),
            round((c[i] / max(last20) - 1) * 100, 2),
            int(xg), b1, b2, None, round(sum(last20) / 20, 2),
        ]
    return rows

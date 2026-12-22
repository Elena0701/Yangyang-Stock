"""One-session delayed, daily equal-weight rebalance using archived ranks.

Run after factors.py. Returns are gross percentage points. Multiply trade by
one-way costs to estimate the cost drag. Missing marks leave that security
flat for the session. No intraday liquidity or suspension lock is modelled.
"""

import json
from math import fsum, isfinite
from pathlib import Path


def load(path):
    return json.loads(path.read_bytes())


def ranks_for(rows, scores):
    """Freeze the four signal-date selections *before* seeing entry quotes."""
    n = len(rows)
    k = (n + 9) // 10
    codes = [r[0][:8] for r in rows]
    if not n or len(scores) != n or len(set(codes)) != n:
        raise ValueError("Signal and scores are not aligned")
    groups = []
    for column in range(4, 8):
        group = [c for c, score in zip(codes, scores) if score[column] <= k]
        if len(group) != k:
            raise ValueError("Invalid top decile")
        groups.append(group)
    return [*groups, codes]


def rebalance(previous, selected, quotes):
    # Use only the presence of an entry quote, never its future return.
    held = [s for s in selected if s in quotes]
    n = len(held)
    weight = 1 / n if n else 0
    target = dict.fromkeys(held, weight)
    # Absolute trading in risky assets, not cash. 0->100% costs 1x,
    # 100%->an entirely different portfolio costs 2x.
    trade = fsum(abs(previous.get(s, 0) - target.get(s, 0))
                 for s in previous.keys() | target.keys())
    missing = sum(quotes[s] is None for s in held)
    returns = {s: quotes[s] if quotes[s] is not None else 0 for s in held}
    ret = fsum(returns.values()) * weight
    if not isfinite(ret) or ret <= -100:
        raise ValueError("Invalid portfolio return")
    # Zero cash yield, full investment when nonempty. Keep precise weights
    # rather than assuming yesterday's positions are still equally weighted.
    drifted = {s: weight * (100 + r) / (100 + ret) for s, r in returns.items()}
    return drifted, {
        "ret": round(ret, 8), "trade": round(trade, 10),
        "n": n, "missing": missing,
    }


def simulate(path, sessions):
    days = sorted(sessions)
    output = []
    previous = [{} for _ in range(5)]
    signal_rows = None
    for signal, entry, end in zip(days, days[1:], days[2:]):
        # Exact market-session labels matter across a holiday or lost file.
        if (sessions[signal]["targets"][0] != entry or
                sessions[entry]["targets"][0] != end):
            signal_rows = None
            previous = [{} for _ in range(5)]
            continue
        if signal_rows is None:
            signal_rows = load(path / (signal + ".json"))
        groups = ranks_for(signal_rows, load(path / (signal + ".scores.json")))
        entry_rows = load(path / (entry + ".json"))
        quotes = {row[0][:8]: row[17] for row in entry_rows
                  if isfinite(row[1]) and row[1] > 0}
        if (len(signal_rows) != sessions[signal]["n"] or
                len(quotes) != sessions[entry]["n"]):
            raise ValueError("Incomplete snapshot: " + entry)
        results = []
        for i, group in enumerate(groups):
            previous[i], report = rebalance(previous[i], group, quotes)
            results.append(report)
        output.append({
            "signal": signal, "entry": entry, "date": end,
            "models": results[:4], "base": results[4],
        })
        signal_rows = entry_rows
    return output


def build(site=Path("site")):
    meta = load(site / "meta.json")
    for kind in ("stock", "etf"):
        folder = site / kind
        history = simulate(folder, meta[kind])
        (folder / "sim.json").write_text(
            json.dumps(history, separators=(",", ":"), allow_nan=False), encoding="utf8")
        print(f"{kind}: {len(history)} delayed rebalance sessions")


if __name__ == "__main__":
    build()

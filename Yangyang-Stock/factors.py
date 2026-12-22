"""Build the factor research panels from the archived signal-date snapshots.

Run after daily.py or publish.py. This script never rewrites the archives.
Outputs follow the archive's row order, with one small cross-section per date.
"""

from __future__ import annotations

import gzip
import json
from math import fsum, isfinite, sqrt
from pathlib import Path
from time import perf_counter


HORIZONS = (1, 3, 5, 10)
MODELS = ("combo", "momentum", "lowvol", "reversal")


def midranks(values):
    """Twice the zero-based ascending midrank, so that ties stay exact."""
    order = sorted(range(len(values)), key=values.__getitem__)
    ranks = [0] * len(order)
    start = 0
    while start < len(order):
        end = start + 1
        value = values[order[start]]
        while end < len(order) and values[order[end]] == value:
            end += 1
        rank = start + end - 1
        for i in range(start, end):
            ranks[order[i]] = rank
        start = end
    return ranks


def exposures(prices):
    """Use only the last 21 closes in a signal-date archive, in 0.001 yuan."""
    p = prices[-21:]
    if len(p) != 21 or not all(isfinite(x) and x > 0 for x in p):
        raise ValueError("Missing or nonpositive close in signal window")
    moves = [b / a - 1 for a, b in zip(p, p[1:])]
    avg = fsum(moves) / 20
    sigma = sqrt(fsum((x - avg) ** 2 for x in moves) / 19)
    return p[-6] / p[0] - 1, -sigma, 1 - p[-1] / p[-6]


def score(rows):
    """Rank the eligible cross-section before accessing any forward returns."""
    codes = [r[0][:8] for r in rows]
    n = len(codes)
    if not n or len(set(codes)) != n:
        raise ValueError("Empty or duplicated security universe")
    single = [midranks(x) for x in zip(*(exposures(r[14]) for r in rows))]
    # The sum of integer midranks gives an exact equal-weight composite order.
    raw = [[sum(t) for t in zip(*single)], *single]
    ranks = []
    scores = []
    for k, x in enumerate(raw):
        denom = 2 * (n - 1) * (3 if k == 0 else 1)
        scores.append([round(100 * v / denom, 5) if denom else 50 for v in x])
        order = sorted(range(n), key=lambda i: (-x[i], codes[i]))
        rank = [0] * n
        for position, i in enumerate(order, 1):
            rank[i] = position
        ranks.append(rank)
    return list(zip(*scores, *ranks)), raw, ranks


def rank_ic(factor, centered_target):
    """Spearman correlation on complete pairs. Constant vectors have no IC."""
    center = len(factor) - 1
    x = [v - center for v in midranks(factor)]
    y = centered_target
    norm = sqrt(sum(a * a for a in x) * sum(b * b for b in y))
    return round(sum(a * b for a, b in zip(x, y)) / norm, 8) if norm else None


def mean(data):
    return round(fsum(data) / len(data), 8) if data else None


def evaluate(rows, returns):
    scores, raw, ranks = score(rows)
    n = len(rows)
    if len(returns) != n or any(len(r) != len(HORIZONS) for r in returns):
        raise ValueError("Archive and forward-return dimensions do not match")
    total = (n + 9) // 10
    models = [[] for _ in MODELS]
    for outcomes in zip(*returns):
        valid = [i for i, y in enumerate(outcomes) if y is not None]
        y = [outcomes[i] for i in valid]
        if not all(map(isfinite, y)):
            raise ValueError("Non-finite forward return")
        benchmark = mean(y)
        centered = [v - (len(y) - 1) for v in midranks(y)]
        for model, factor, order in zip(models, raw, ranks):
            # Select before removing missing outcomes, never promote replacements.
            top = [outcomes[i] for i in valid if order[i] <= total]
            groups = [[] for _ in range(5)]
            for i in valid:
                groups[4 - (order[i] - 1) * 5 // n].append(outcomes[i])
            model.append({
                "n": len(top), "total": total,
                "mean": mean(top), "base": benchmark,
                "win": round(100 * sum(v > 0 for v in top) / len(top), 6) if top else None,
                "ic": rank_ic([factor[i] for i in valid], centered),
                "q": [mean(group) for group in groups], "universe": len(valid),
            })
    return scores, models


def output(path, data):
    path.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False), encoding="utf8")


def build(source=Path("records"), destination=Path("site")):
    for kind in ("stock", "etf"):
        start = perf_counter()
        root = source / kind
        site = destination / kind
        site.mkdir(parents=True, exist_ok=True)
        index = json.loads((root / "index.json").read_text(encoding="utf8"))
        lab = {}
        for d in sorted(index)[-250:]:
            rows = json.loads(gzip.decompress((root / (d + ".gz")).read_bytes()))
            returns = json.loads(gzip.decompress((root / (d + ".ret")).read_bytes()))
            if len(rows) != index[d]["n"]:
                raise ValueError(f"{kind} {d} archive count mismatch")
            scores, lab[d] = evaluate(rows, returns)
            output(site / (d + ".scores.json"), scores)
        output(site / "lab.json", lab)
        print(f"{kind}: {len(lab)} sessions in {perf_counter() - start:.1f}s", flush=True)


if __name__ == "__main__":
    build()

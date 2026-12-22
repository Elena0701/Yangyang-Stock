"""Reproducibility checks executed before publishing to Pages."""
import json
from pathlib import Path
from math import isclose, ceil
import unittest

from factors import evaluate, midranks
from sim import rebalance

def read(path):
    return json.loads(path.read_bytes())

class ResearchTests(unittest.TestCase):
    def test_rank_ties_and_no_lookahead(self):
        self.assertEqual(midranks([3, 1, 1, 4]), [4, 1, 1, 6])
        rows = [[f'sh{n:06} X'] + [None]*13 + [[1000+n*t for t in range(60)]] for n in range(20)]
        ranks, summaries = evaluate(rows, [[i, None, 0, 1] for i in range(20)])
        inverted, _ = evaluate(rows, [[-i, 1, 2, None] for i in range(20)])
        self.assertEqual(ranks, inverted)
        self.assertAlmostEqual(summaries[1][0]['ic'], 1)
        self.assertIsNone(summaries[0][1]['mean'])
        self.assertEqual(summaries[0][2]['win'], 0)
        self.assertIsNone(summaries[1][3]['ic'])

    def test_drift_and_unpriced_holdings(self):
        weights, p = rebalance({}, ['A','B'], {'A':10, 'B':-10})
        self.assertAlmostEqual(p['trade'], 1)
        self.assertAlmostEqual(weights['A'], .55)
        _, p = rebalance(weights, ['A','B'], {'A':2, 'B':None})
        self.assertAlmostEqual(p['trade'], .1)
        self.assertEqual((p['ret'], p['missing'], p['n']), (1,1,2))
        _, p = rebalance(weights, ['C'], {'C':2})
        self.assertAlmostEqual(p['trade'], 2)

    def test_published_snapshots(self):
        root = Path('site')
        meta = read(root/'meta.json')
        for kind in ('stock','etf'):
            folder = root/kind
            lab = read(folder/'lab.json')
            days = sorted(meta[kind])
            self.assertEqual(sorted(lab), days)
            self.assertEqual(days[-1],meta['asof'])
            runs = read(folder/'sim.json')
            self.assertTrue(runs)
            for d in runs:
                self.assertEqual(meta[kind][d['signal']]['targets'][0], d['entry'])
                self.assertEqual(meta[kind][d['entry']]['targets'][0], d['date'])
                self.assertLess(d['signal'],d['entry'])
                self.assertLess(d['entry'],d['date'])
                for obs in d['models'] + [d['base']]:
                    self.assertTrue(0 <= obs['missing'] <= obs['n'])
                    self.assertTrue(0 <= obs['trade'] <= 2.00001)
            for day in days[::15]+[days[-1]]:
                rows = read(folder/(day+'.json'))
                scores = read(folder/(day+'.scores.json'))
                n = meta[kind][day]['n']
                self.assertEqual(len(rows),n)
                self.assertEqual(len(scores),n)
                for model in range(4):
                    self.assertEqual(sorted(s[model+4] for s in scores),list(range(1,n+1)))
                    for h,summary in enumerate(lab[day][model]):
                        top = [r[h+17] for r,s in zip(rows,scores) if s[4+model] <= ceil(n/10) and r[h+17] is not None]
                        self.assertEqual(summary['n'],len(top))
                        if top:
                            self.assertTrue(isclose(summary['mean'],sum(top)/len(top),abs_tol=1e-7))
                            self.assertTrue(isclose(summary['win'],100*sum(v>0 for v in top)/len(top),abs_tol=1e-5))
                        else:
                            self.assertIsNone(summary['mean'])

if __name__ == '__main__':
    unittest.main()


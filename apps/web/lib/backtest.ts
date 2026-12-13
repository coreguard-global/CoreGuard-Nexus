import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot } from './repo';

/**
 * The real per-stock backtest the investor screen shows. Prices are the
 * adjusted closes in data/egx10-real-daily.csv (REAL, retrieved 2026-12-13);
 * the two corporate actions the adjusted series missed are back-adjusted
 * with the same rule as scripts/backtest-egx10.ts. ORAS is not in the file:
 * the feed carries no trading data for it, so it is excluded, not invented.
 */

export type BacktestSummary = {
  symbols: string[];
  sessions: number;
  firstDate: string;
  lastDate: string;
  maxDrawdown: number;
  annualisedVolatility: number;
  averagePairwiseCorrelation: number;
  source: string;
};

function maxDrawdown(values: number[]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const value of values) {
    peak = Math.max(peak, value);
    worst = Math.min(worst, value / peak - 1);
  }
  return worst;
}

function correlation(a: number[], b: number[]): number {
  const mean = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i += 1) {
    num += ((a[i] as number) - ma) * ((b[i] as number) - mb);
    da += ((a[i] as number) - ma) ** 2;
    db += ((b[i] as number) - mb) ** 2;
  }
  const den = Math.sqrt(da * db);
  return den === 0 ? 0 : num / den;
}

/** Equal-weight, daily-rebalanced summary over the real price file. */
export function readBacktest(): BacktestSummary {
  const csv = readFileSync(join(repoRoot(), 'data', 'egx10-real-daily.csv'), 'utf8');
  const lines = csv
    .trim()
    .split('\n')
    .map((l) => l.replace(/\r$/, ''));
  const symbols = (lines[0] as string).split(',').slice(1);
  const dates: string[] = [];
  const closes: Record<string, number[]> = Object.fromEntries(symbols.map((s) => [s, []]));
  for (const line of lines.slice(1)) {
    if (!line) continue;
    const cells = line.split(',');
    dates.push(cells[0] as string);
    for (let c = 0; c < symbols.length; c += 1) {
      (closes[symbols[c] as string] as number[]).push(Number(cells[c + 1]));
    }
  }

  // Same back-adjustment rule as scripts/backtest-egx10.ts.
  for (const symbol of symbols) {
    const series = closes[symbol] as number[];
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 1; i < series.length; i += 1) {
        const prev = series[i - 1] as number;
        const cur = series[i] as number;
        if (cur / prev - 1 > -0.25) continue;
        const window = series.slice(i, i + 5);
        const postMean = window.reduce((a, b) => a + b, 0) / window.length;
        if (Math.abs(postMean / cur - 1) > 0.1) continue;
        const ratio = cur / prev;
        for (let j = 0; j < i; j += 1) series[j] = (series[j] as number) * ratio;
        changed = true;
        break;
      }
    }
  }

  const returns: Record<string, number[]> = {};
  for (const s of symbols) {
    const series = closes[s] as number[];
    returns[s] = series.slice(1).map((v, i) => v / (series[i] as number) - 1);
  }
  const first = returns[symbols[0] as string] as number[];
  const ewReturns = first.map(
    (_, i) =>
      symbols.reduce((acc, s) => acc + ((returns[s] as number[])[i] as number), 0) / symbols.length,
  );
  const curve = [1];
  for (const r of ewReturns) curve.push((curve[curve.length - 1] as number) * (1 + r));
  const meanR = ewReturns.reduce((a, b) => a + b, 0) / ewReturns.length;
  const variance = ewReturns.reduce((acc, r) => acc + (r - meanR) ** 2, 0) / (ewReturns.length - 1);

  const correlations: number[] = [];
  for (let i = 0; i < symbols.length; i += 1) {
    for (let j = i + 1; j < symbols.length; j += 1) {
      correlations.push(
        correlation(
          returns[symbols[i] as string] as number[],
          returns[symbols[j] as string] as number[],
        ),
      );
    }
  }

  return {
    symbols,
    sessions: dates.length,
    firstDate: dates[0] as string,
    lastDate: dates[dates.length - 1] as string,
    maxDrawdown: maxDrawdown(curve),
    annualisedVolatility: Math.sqrt(variance) * Math.sqrt(252),
    averagePairwiseCorrelation: correlations.reduce((a, b) => a + b, 0) / correlations.length,
    source: 'data/egx10-real-daily.csv',
  };
}

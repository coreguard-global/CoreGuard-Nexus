/**
 * Real per-stock backtest over the EGX 30 names the demo allocates to.
 *
 *   npx tsx scripts/backtest-egx10.ts [--tolerance 0.12] [--json]
 *
 * Source: Yahoo Finance chart API for the Egypt Exchange listings
 * (COMI.CA, ADIB.CA, ...), adjusted closes (split- and dividend-adjusted),
 * retrieved 2026-12-13, saved as-is in data/egx10-real-daily.csv.
 * Window: the sessions every included symbol traded (intersection).
 *
 * Two documented data facts, handled openly:
 * - ORAS is excluded: the feed returns one constant price for the whole
 *   window (no trading data), so including it would fabricate a 0% risk.
 * - Two corporate actions are not reflected in the adjusted series
 *   (ADIB 2025-05-26, ratio 0.5053; EFIH 2025-05-25, ratio 0.6883).
 *   Rule, applied mechanically: a one-day fall of 25% or more whose level
 *   holds for the next five sessions is back-adjusted (all earlier prices
 *   scaled by the ratio), because it is a corporate action, not a loss.
 *
 * Method: equal weights across the included symbols, daily rebalancing
 * (the same equal-weight scheme @nexus/portfolio proposes), plus a
 * buy-and-hold variant and a monthly-rebalance variant with an assumed
 * cost per unit of turnover. Costs are an assumption, labelled as such.
 * No future data is used: weights are fixed by the scheme, prices only
 * move them. This measures what the equal-weight scheme would have done;
 * it does not claim any strategy makes money.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type PriceTable = {
  dates: string[];
  symbols: string[];
  /** Adjusted closes per symbol, aligned with dates. */
  closes: Record<string, number[]>;
};

export type BacktestResult = {
  symbols: string[];
  sessions: number;
  firstDate: string;
  lastDate: string;
  adjustments: { symbol: string; date: string; ratio: number }[];
  perSymbol: { symbol: string; cumulativeReturn: number; maxDrawdown: number }[];
  /** Equal weight, rebalanced daily. Drawdowns are shares (negative). */
  dailyRebalanced: {
    cumulativeReturn: number;
    maxDrawdown: number;
    annualisedVolatility: number;
    worstDay: number;
  };
  buyAndHold: { cumulativeReturn: number; maxDrawdown: number };
  monthlyRebalance: {
    costBps: number;
    cumulativeReturn: number;
    maxDrawdown: number;
    totalCostDrag: number;
  }[];
  averagePairwiseCorrelation: number;
};

/** Parse the wide CSV: date,<SYMS...>. Throws on any malformed row. */
export function parsePriceTable(csv: string): PriceTable {
  const lines = csv
    .trim()
    .split('\n')
    .map((l) => l.replace(/\r$/, ''));
  const header = lines[0]?.split(',') ?? [];
  const symbols = header.slice(1);
  if (header[0] !== 'date' || symbols.length === 0) {
    throw new Error(`bad header: ${lines[0] ?? ''}`);
  }
  const dates: string[] = [];
  const closes: Record<string, number[]> = Object.fromEntries(symbols.map((s) => [s, []]));
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    const cells = line.split(',');
    if (cells.length !== symbols.length + 1) {
      throw new Error(`line ${i + 1}: expected ${symbols.length + 1} cells`);
    }
    const date = cells[0] ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`line ${i + 1}: bad date ${date}`);
    dates.push(date);
    for (let c = 0; c < symbols.length; c += 1) {
      const value = Number(cells[c + 1]);
      if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`line ${i + 1}: bad close for ${symbols[c]}`);
      }
      closes[symbols[c] as string]?.push(value);
    }
  }
  return { dates, symbols, closes };
}

/**
 * Back-adjust corporate actions the adjusted series missed. Rule: a
 * one-day fall of 25% or more after which the price level holds for five
 * sessions (within 10%) is scaled into all earlier prices.
 */
export function backAdjust(table: PriceTable): {
  closes: Record<string, number[]>;
  adjustments: BacktestResult['adjustments'];
} {
  const closes: Record<string, number[]> = Object.fromEntries(
    table.symbols.map((s) => [s, [...(table.closes[s] ?? [])]]),
  );
  const adjustments: BacktestResult['adjustments'] = [];
  for (const symbol of table.symbols) {
    const series = closes[symbol] as number[];
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 1; i < table.dates.length; i += 1) {
        const prev = series[i - 1] as number;
        const cur = series[i] as number;
        if (cur / prev - 1 > -0.25) continue;
        const window = series.slice(i, i + 5);
        const postMean = window.reduce((a, b) => a + b, 0) / window.length;
        if (Math.abs(postMean / cur - 1) > 0.1) continue;
        const ratio = cur / prev;
        for (let j = 0; j < i; j += 1) series[j] = (series[j] as number) * ratio;
        adjustments.push({ symbol, date: table.dates[i] as string, ratio });
        changed = true;
        break;
      }
    }
  }
  return { closes, adjustments };
}

function maxDrawdown(values: number[]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const value of values) {
    peak = Math.max(peak, value);
    worst = Math.min(worst, value / peak - 1);
  }
  return worst;
}

function dailyReturns(series: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < series.length; i += 1) {
    out.push((series[i] as number) / (series[i - 1] as number) - 1);
  }
  return out;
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

export function runBacktest(table: PriceTable, costBpsList: number[] = [10, 25]): BacktestResult {
  const { closes, adjustments } = backAdjust(table);
  const { symbols, dates } = table;
  const n = symbols.length;
  const returns = Object.fromEntries(symbols.map((s) => [s, dailyReturns(closes[s] as number[])]));

  const perSymbol = symbols.map((symbol) => {
    const series = closes[symbol] as number[];
    return {
      symbol,
      cumulativeReturn: (series[series.length - 1] as number) / (series[0] as number) - 1,
      maxDrawdown: maxDrawdown(series),
    };
  });

  const ewReturns = (returns[symbols[0] as string] as number[]).map(
    (_, i) => symbols.reduce((acc, s) => acc + ((returns[s] as number[])[i] as number), 0) / n,
  );
  const ewCurve = [1];
  for (const r of ewReturns) ewCurve.push((ewCurve[ewCurve.length - 1] as number) * (1 + r));
  const meanR = ewReturns.reduce((a, b) => a + b, 0) / ewReturns.length;
  const variance = ewReturns.reduce((acc, r) => acc + (r - meanR) ** 2, 0) / (ewReturns.length - 1);

  const buyHoldCurve = dates.map(
    (_, i) =>
      symbols.reduce(
        (acc, s) =>
          acc + ((closes[s] as number[])[i] as number) / ((closes[s] as number[])[0] as number),
        0,
      ) / n,
  );

  const correlations: number[] = [];
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      correlations.push(
        correlation(
          returns[symbols[i] as string] as number[],
          returns[symbols[j] as string] as number[],
        ),
      );
    }
  }

  const monthlyRebalance = costBpsList.map((costBps) => {
    const weights = Object.fromEntries(symbols.map((s) => [s, 1 / n]));
    let value = 1;
    let peak = 1;
    let worst = 0;
    let drag = 0;
    for (let i = 1; i < dates.length; i += 1) {
      let total = 0;
      const drifted: Record<string, number> = {};
      for (const s of symbols) {
        drifted[s] =
          (weights[s] as number) *
          (((closes[s] as number[])[i] as number) / ((closes[s] as number[])[i - 1] as number));
        total += drifted[s] as number;
      }
      value *= total;
      for (const s of symbols) weights[s] = (drifted[s] as number) / total;
      if ((dates[i] as string).slice(0, 7) !== (dates[i - 1] as string).slice(0, 7)) {
        const turnover = symbols.reduce(
          (acc, s) => acc + Math.abs((weights[s] as number) - 1 / n),
          0,
        );
        const cost = turnover * (costBps / 10_000);
        drag += cost;
        value *= 1 - cost;
        for (const s of symbols) weights[s] = 1 / n;
      }
      peak = Math.max(peak, value);
      worst = Math.min(worst, value / peak - 1);
    }
    return { costBps, cumulativeReturn: value - 1, maxDrawdown: worst, totalCostDrag: drag };
  });

  return {
    symbols,
    sessions: dates.length,
    firstDate: dates[0] as string,
    lastDate: dates[dates.length - 1] as string,
    adjustments,
    perSymbol,
    dailyRebalanced: {
      cumulativeReturn: (ewCurve[ewCurve.length - 1] as number) - 1,
      maxDrawdown: maxDrawdown(ewCurve),
      annualisedVolatility: Math.sqrt(variance) * Math.sqrt(252),
      worstDay: Math.min(...ewReturns),
    },
    buyAndHold: {
      cumulativeReturn: (buyHoldCurve[buyHoldCurve.length - 1] as number) - 1,
      maxDrawdown: maxDrawdown(buyHoldCurve),
    },
    monthlyRebalance,
    averagePairwiseCorrelation: correlations.reduce((a, b) => a + b, 0) / correlations.length,
  };
}

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const CSV_PATH = join(ROOT, 'data', 'egx10-real-daily.csv');
const pct = (x: number) => `${(x * 100).toFixed(2)}%`;

function main(argv: string[]): void {
  let tolerance = 0.12;
  let asJson = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--tolerance') tolerance = Number(argv[i + 1]);
    if (argv[i] === '--json') asJson = true;
  }
  const result = runBacktest(parsePriceTable(readFileSync(CSV_PATH, 'utf8')));
  if (asJson) {
    console.log(JSON.stringify(result, null, 1));
    return;
  }
  console.log(`EGX equal-weight backtest (REAL adjusted closes)`);
  console.log(`symbols   ${result.symbols.join(' ')} (ORAS excluded: no trading data in feed)`);
  console.log(`window    ${result.firstDate} -> ${result.lastDate}, ${result.sessions} sessions`);
  console.log(
    `adjust    ${result.adjustments.map((a) => `${a.symbol} ${a.date} x${a.ratio.toFixed(4)}`).join('; ')}`,
  );
  console.log('');
  for (const row of result.perSymbol) {
    console.log(
      `${row.symbol.padEnd(6)} cumret ${pct(row.cumulativeReturn).padStart(9)}  maxDD ${pct(row.maxDrawdown)}`,
    );
  }
  console.log('');
  const ew = result.dailyRebalanced;
  console.log(
    `EW daily-rebalanced  cumret ${pct(ew.cumulativeReturn)}  maxDD ${pct(ew.maxDrawdown)}  vol ${pct(ew.annualisedVolatility)}  worst day ${pct(ew.worstDay)}`,
  );
  console.log(
    `EW buy-and-hold      cumret ${pct(result.buyAndHold.cumulativeReturn)}  maxDD ${pct(result.buyAndHold.maxDrawdown)}`,
  );
  for (const m of result.monthlyRebalance) {
    console.log(
      `monthly rebal ${String(m.costBps).padStart(3)}bps  cumret ${pct(m.cumulativeReturn)}  maxDD ${pct(m.maxDrawdown)}  cost drag ${pct(m.totalCostDrag)}`,
    );
  }
  console.log(`avg pairwise correlation ${result.averagePairwiseCorrelation.toFixed(3)}`);
  const share = tolerance / Math.abs(ew.maxDrawdown);
  console.log('');
  console.log(
    `Investor tolerance ${pct(tolerance)}: the real EW drawdown ${pct(ew.maxDrawdown)} ` +
      `${Math.abs(ew.maxDrawdown) <= tolerance ? 'is INSIDE' : 'BREACHES'} the tolerance. ` +
      `Equity share consistent with the tolerance on this window: ${(share * 100).toFixed(1)}%.`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2));
}

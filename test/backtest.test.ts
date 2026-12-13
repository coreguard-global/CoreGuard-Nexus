import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { backAdjust, parsePriceTable, runBacktest } from '../scripts/backtest-egx10';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CSV = readFileSync(join(ROOT, 'data', 'egx10-real-daily.csv'), 'utf8');
const table = parsePriceTable(CSV);
const result = runBacktest(table);

describe('the real per-stock file', () => {
  it('has nine symbols (ORAS excluded: the feed carries no trading data for it)', () => {
    expect(table.symbols).toEqual([
      'COMI',
      'ADIB',
      'ETEL',
      'HRHO',
      'TMGH',
      'SWDY',
      'ABUK',
      'SKPC',
      'EFIH',
    ]);
    expect(table.symbols).not.toContain('ORAS');
  });

  it('covers 722 common sessions, 2023-12-13 to 2026-12-10', () => {
    expect(result.sessions).toBe(722);
    expect(result.firstDate).toBe('2023-12-13');
    expect(result.lastDate).toBe('2026-12-10');
  });

  it('every close is positive and finite', () => {
    for (const symbol of table.symbols) {
      for (const close of table.closes[symbol] ?? []) {
        expect(Number.isFinite(close)).toBe(true);
        expect(close).toBeGreaterThan(0);
      }
    }
  });
});

describe('the back adjustment rule', () => {
  it('adjusts exactly the two corporate actions the adjusted series missed', () => {
    expect(result.adjustments).toHaveLength(2);
    expect(result.adjustments.map((a) => a.symbol)).toEqual(['ADIB', 'EFIH']);
    expect(result.adjustments[0]?.date).toBe('2025-05-26');
    expect(result.adjustments[1]?.date).toBe('2025-05-25');
  });

  it('leaves no one-day fall of 25% or more after adjustment', () => {
    const { closes } = backAdjust(table);
    for (const symbol of table.symbols) {
      const series = closes[symbol] as number[];
      for (let i = 1; i < series.length; i += 1) {
        expect((series[i] as number) / (series[i - 1] as number)).toBeGreaterThan(0.75);
      }
    }
  });
});

describe('the equal-weight result on real prices', () => {
  it('falls more than the demo investor tolerance of 12%', () => {
    expect(result.dailyRebalanced.maxDrawdown).toBeLessThan(-0.12);
    expect(result.dailyRebalanced.maxDrawdown).toBeCloseTo(-0.2654, 2);
  });

  it('is volatile and only moderately correlated across names', () => {
    expect(result.dailyRebalanced.annualisedVolatility).toBeGreaterThan(0.2);
    expect(result.averagePairwiseCorrelation).toBeGreaterThan(0.2);
    expect(result.averagePairwiseCorrelation).toBeLessThan(0.4);
  });

  it('costs are a small drag at an assumed 10bps per monthly rebalance', () => {
    const monthly = result.monthlyRebalance.find((m) => m.costBps === 10);
    expect(monthly).toBeDefined();
    expect(monthly?.totalCostDrag).toBeGreaterThan(0);
    expect(monthly?.totalCostDrag).toBeLessThan(0.01);
  });
});

describe('the parser', () => {
  it('rejects a malformed row', () => {
    expect(() => parsePriceTable('date,COMI\n2026-01-01,nope')).toThrow(/bad close/);
  });
});

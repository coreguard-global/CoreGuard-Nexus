import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  type AllocateInput,
  allocate,
  type PortfolioIntent,
  proposedDecisionSchema,
} from './index';

const DECIDED_AT = '2026-12-10T09:00:00.000Z';

function sampleIntent(): PortfolioIntent {
  return {
    currency: 'EGP',
    horizonYears: 3,
    maxDrawdownTolerance: 0.15,
    constraints: {
      maxSingleAssetWeight: 0.25,
      maxSectorWeight: 0.4,
      allowedAssetClasses: ['equity', 'cash'],
      excludedSymbols: [],
      rebalanceBandPct: 0.05,
    },
  };
}

function sampleInput(overrides: Partial<AllocateInput> = {}): AllocateInput {
  return {
    intent: sampleIntent(),
    portfolioValueEgp: 100_000,
    equityDrawdown: { atFullEquity: 0.5, source: 'test-series' },
    decidedAt: DECIDED_AT,
    decisionId: 'decision-001',
    ...overrides,
  };
}

function totalOf(weights: { weight: number }[]): number {
  return weights.reduce((sum, holding) => sum + holding.weight, 0);
}

describe('allocate', () => {
  it('returns a decision that matches the published shape', () => {
    const decision = allocate(sampleInput());
    expect(proposedDecisionSchema.safeParse(decision).success).toBe(true);
    expect(decision.decisionId).toBe('decision-001');
    expect(decision.decidedAt).toBe(DECIDED_AT);
  });

  it('keeps the weights at one', () => {
    const decision = allocate(sampleInput());
    expect(totalOf(decision.holdings)).toBeCloseTo(1, 9);
  });

  it('sets the equity share from the tolerance and the measured drawdown', () => {
    const decision = allocate(sampleInput());
    const equity = decision.holdings
      .filter((holding) => holding.assetClass === 'equity')
      .reduce((sum, holding) => sum + holding.weight, 0);
    // 0.15 tolerance over a 0.5 drawdown leaves 0.3 in equity.
    expect(equity).toBeCloseTo(0.3, 9);
  });

  it('keeps the rest in cash when cash is allowed', () => {
    const decision = allocate(sampleInput());
    const cash = decision.holdings.find((holding) => holding.symbol === 'CASH');
    expect(cash?.weight).toBeCloseTo(0.7, 9);
  });

  it('respects the single asset cap and puts the rest in cash', () => {
    const intent = sampleIntent();
    intent.maxDrawdownTolerance = 0.5;
    intent.constraints.maxSingleAssetWeight = 0.05;
    const decision = allocate(sampleInput({ intent }));
    for (const holding of decision.holdings.filter((entry) => entry.assetClass === 'equity')) {
      expect(holding.weight).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    const cash = decision.holdings.find((holding) => holding.symbol === 'CASH');
    expect(cash?.weight).toBeGreaterThan(0.4);
  });

  it('respects the sector cap', () => {
    const intent = sampleIntent();
    intent.maxDrawdownTolerance = 0.5;
    intent.constraints.maxSingleAssetWeight = 0.5;
    intent.constraints.maxSectorWeight = 0.05;
    const decision = allocate(sampleInput({ intent }));
    const bySector = new Map<string, number>();
    for (const holding of decision.holdings.filter((entry) => entry.assetClass === 'equity')) {
      bySector.set(holding.sector, (bySector.get(holding.sector) ?? 0) + holding.weight);
    }
    for (const weight of bySector.values()) {
      expect(weight).toBeLessThanOrEqual(0.05 + 1e-9);
    }
  });

  it('never uses an excluded symbol', () => {
    const intent = sampleIntent();
    intent.constraints.excludedSymbols = ['COMI', 'ETEL'];
    const decision = allocate(sampleInput({ intent }));
    const symbols = decision.holdings.map((holding) => holding.symbol);
    expect(symbols).not.toContain('COMI');
    expect(symbols).not.toContain('ETEL');
  });

  it('keeps everything in cash when equity is not allowed', () => {
    const intent = sampleIntent();
    intent.constraints.allowedAssetClasses = ['cash'];
    const decision = allocate(sampleInput({ intent }));
    expect(decision.holdings).toHaveLength(1);
    expect(decision.holdings[0]?.symbol).toBe('CASH');
    expect(decision.estimatedMaxDrawdown).toBe(0);
  });

  it('reports the drawdown the portfolio can take', () => {
    const decision = allocate(sampleInput());
    expect(decision.estimatedMaxDrawdown).toBeCloseTo(0.15, 9);
  });

  it('is deterministic for the same input', () => {
    expect(allocate(sampleInput())).toEqual(allocate(sampleInput()));
  });

  it('rounds every weight to four decimals', () => {
    const decision = allocate(sampleInput());
    for (const holding of decision.holdings) {
      expect(Number(holding.weight.toFixed(4))).toBe(holding.weight);
    }
  });

  it('rebalances from an empty book and charges the full turnover', () => {
    const decision = allocate(sampleInput());
    expect(decision.action).toBe('rebalance');
    expect(decision.orderValueEgp).toBe(100_000);
  });

  it('holds when the current weights are inside the band', () => {
    const first = allocate(sampleInput());
    const second = allocate(sampleInput({ current: first.holdings }));
    expect(second.action).toBe('hold');
    expect(second.orderValueEgp).toBe(0);
    expect(second.holdings).toEqual(first.holdings);
  });

  it('rebalances when a weight is outside the band', () => {
    const first = allocate(sampleInput());
    const moved = first.holdings.map((holding) =>
      holding.symbol === 'COMI' ? { ...holding, weight: 0.2 } : holding,
    );
    const second = allocate(sampleInput({ current: moved }));
    expect(second.action).toBe('rebalance');
    expect(second.orderValueEgp).toBeGreaterThan(0);
  });

  it('names its evidence', () => {
    const decision = allocate(sampleInput());
    expect(decision.evidence.marketData).toBe('test-series');
    expect(decision.evidence.modelVersion).toBe('portfolio-engine/0.1.0');
    expect(decision.evidence.universe).toBe('egx-universe/1');
  });

  it('explains the weights in the rationale', () => {
    const decision = allocate(sampleInput());
    expect(decision.rationale).toContain('30%');
    expect(decision.rationale).toContain('15%');
  });

  it('rejects a zero drawdown input', () => {
    expect(() =>
      allocate(sampleInput({ equityDrawdown: { atFullEquity: 0, source: 'bad' } })),
    ).toThrow();
  });

  it('rejects a negative portfolio value', () => {
    expect(() => allocate(sampleInput({ portfolioValueEgp: -1 }))).toThrow();
  });

  it('rejects an intent without an allowed asset class', () => {
    const intent = sampleIntent();
    intent.constraints.allowedAssetClasses = [];
    expect(() => allocate(sampleInput({ intent }))).toThrow();
  });

  it('gives every name the same weight', () => {
    const decision = allocate(sampleInput());
    const equity = decision.holdings.filter((holding) => holding.assetClass === 'equity');
    const first = equity[0]?.weight;
    for (const holding of equity) {
      expect(holding.weight).toBe(first);
    }
  });
});

const ANCHORS = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'data',
  'egx30-anchors.csv',
);

/**
 * The deepest fall from a peak in the real EGX 30 closes, as a positive share.
 * These 36 closes are sampled, not every session, so this is a lower bound on
 * the true drawdown: a fall between two samples is not seen here.
 */
function measuredDrawdown(): number {
  const closes = readFileSync(ANCHORS, 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map((row) => Number(row.split(',')[1]))
    .filter((value) => Number.isFinite(value));

  let peak = closes[0] ?? 0;
  let worst = 0;
  for (const close of closes) {
    if (close > peak) peak = close;
    if (peak > 0) worst = Math.max(worst, (peak - close) / peak);
  }
  return worst;
}

describe('allocate with the measured EGX 30 drawdown', () => {
  const atFullEquity = measuredDrawdown();

  function withRealDrawdown(tolerance: number) {
    const intent = sampleIntent();
    intent.maxDrawdownTolerance = tolerance;
    return allocate(
      sampleInput({
        intent,
        equityDrawdown: { atFullEquity, source: 'data/egx30-anchors.csv' },
        portfolioValueEgp: 250_000,
      }),
    );
  }

  it('reads a 10.22% fall from the 36 real closes', () => {
    expect(atFullEquity).toBeCloseTo(0.10219, 5);
  });

  it('keeps the estimated drawdown under a 15% tolerance', () => {
    const decision = withRealDrawdown(0.15);
    expect(decision.estimatedMaxDrawdown).toBeLessThanOrEqual(0.15);
    // The anchors fell less than the tolerance, so the whole book is in equity.
    expect(decision.estimatedMaxDrawdown).toBeCloseTo(atFullEquity, 4);
    expect(decision.holdings.find((holding) => holding.symbol === 'CASH')).toBeUndefined();
    expect(decision.evidence.marketData).toBe('data/egx30-anchors.csv');
  });

  it('keeps the estimated drawdown under a tolerance tighter than the fall', () => {
    const decision = withRealDrawdown(0.08);
    expect(decision.estimatedMaxDrawdown).toBeLessThanOrEqual(0.08);
    expect(decision.estimatedMaxDrawdown).toBeCloseTo(0.08, 4);
    const cash = decision.holdings.find((holding) => holding.symbol === 'CASH');
    expect(cash?.weight).toBeGreaterThan(0.2);
    expect(decision.rationale).toContain('10.2%');
  });
});

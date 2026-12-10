import { describe, expect, it } from 'vitest';
import { runScenarios, SCENARIOS_VERSION, type ScenarioInput } from './index';

function base(): ScenarioInput {
  return {
    decision: {
      decisionId: 'decision-001',
      holdings: [
        { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: 0.2 },
        { symbol: 'ETEL', assetClass: 'equity', sector: 'telecom', weight: 0.2 },
        { symbol: 'SWDY', assetClass: 'equity', sector: 'industrials', weight: 0.2 },
        { symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 0.4 },
      ],
    },
    portfolioValueEgp: 250_000,
    baseDrawdown: { atFullEquity: 0.1348, source: 'data/egx30-synthetic-daily.csv' },
    baseMaxDrawdownTolerance: 0.08,
    scenarios: [
      { id: 'fall-27', kind: 'deeper_fall', drawdownAtFullEquity: 0.27 },
      { id: 'limit-3', kind: 'tighter_limit', maxDrawdownTolerance: 0.03 },
    ],
  };
}

describe('runScenarios', () => {
  it('reads the equity and cash shares from the holdings', () => {
    const report = runScenarios(base());

    expect(report.version).toBe(SCENARIOS_VERSION);
    expect(report.decisionId).toBe('decision-001');
    expect(report.equityWeight).toBeCloseTo(0.6, 9);
    expect(report.cashWeight).toBeCloseTo(0.4, 9);
  });

  it('tests a deeper EGX 30 fall against the current limit', () => {
    const report = runScenarios(base());
    const result = report.results.find((entry) => entry.id === 'fall-27');

    // 60% equity times a 27% fall is a 16.2% portfolio loss against an 8% limit.
    expect(result?.portfolioLossPct).toBeCloseTo(0.162, 9);
    expect(result?.portfolioLossEgp).toBe(40_500);
    expect(result?.maxDrawdownTolerance).toBe(0.08);
    expect(result?.withinLimit).toBe(false);
    expect(result?.headroomPct).toBeCloseTo(-0.082, 9);
    expect(result?.needsLowerEquity).toBe(true);
  });

  it('passes a deeper fall that stays inside the limit', () => {
    const input = base();
    input.scenarios = [{ id: 'fall-10', kind: 'deeper_fall', drawdownAtFullEquity: 0.1 }];

    const result = runScenarios(input).results[0];
    expect(result?.portfolioLossPct).toBeCloseTo(0.06, 9);
    expect(result?.withinLimit).toBe(true);
    expect(result?.headroomPct).toBeCloseTo(0.02, 9);
    expect(result?.needsLowerEquity).toBe(false);
  });

  it('tests a tighter limit against the measured fall', () => {
    const report = runScenarios(base());
    const result = report.results.find((entry) => entry.id === 'limit-3');

    expect(result?.drawdownAtFullEquity).toBe(0.1348);
    expect(result?.portfolioLossPct).toBeCloseTo(0.08088, 9);
    expect(result?.withinLimit).toBe(false);
    // 0.03 / 0.1348, the equity share that would sit on a 3% limit.
    expect(result?.equityShareForLimit).toBeCloseTo(0.22255, 4);
  });

  it('caps the share that meets the limit at the whole portfolio', () => {
    const input = base();
    input.scenarios = [{ id: 'limit-20', kind: 'tighter_limit', maxDrawdownTolerance: 0.2 }];

    // A 20% limit is above the 13.48% measured fall, so all equity would fit.
    const result = runScenarios(input).results[0];
    expect(result?.equityShareForLimit).toBe(1);
    expect(result?.withinLimit).toBe(true);
  });

  it('handles a zero limit and a zero fall', () => {
    const input = base();
    input.scenarios = [
      { id: 'limit-0', kind: 'tighter_limit', maxDrawdownTolerance: 0 },
      { id: 'fall-0', kind: 'deeper_fall', drawdownAtFullEquity: 0.0001 },
    ];

    const [zeroLimit, tinyFall] = runScenarios(input).results;
    expect(zeroLimit?.equityShareForLimit).toBe(0);
    expect(zeroLimit?.withinLimit).toBe(false);
    expect(zeroLimit?.needsLowerEquity).toBe(true);
    expect(tinyFall?.withinLimit).toBe(true);
    expect(tinyFall?.portfolioLossPct).toBeCloseTo(0.00006, 12);
  });

  it('gives a cash portfolio no loss under any fall', () => {
    const input = base();
    input.decision.holdings = [{ symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 1 }];
    input.scenarios = [{ id: 'fall-50', kind: 'deeper_fall', drawdownAtFullEquity: 0.5 }];

    const result = runScenarios(input).results[0];
    expect(result?.portfolioLossPct).toBe(0);
    expect(result?.portfolioLossEgp).toBe(0);
    expect(result?.withinLimit).toBe(true);
    expect(result?.equityShareForLimit).toBeCloseTo(0.16, 9);
  });

  it('counts the tests the portfolio fails', () => {
    const report = runScenarios(base());
    expect(report.results).toHaveLength(2);
    expect(report.failing).toBe(2);

    const input = base();
    input.scenarios = [{ id: 'fall-5', kind: 'deeper_fall', drawdownAtFullEquity: 0.05 }];
    expect(runScenarios(input).failing).toBe(0);
  });

  it('keeps the scenario order and gives the same report twice', () => {
    const report = runScenarios(base());
    expect(report.results.map((result) => result.id)).toEqual(['fall-27', 'limit-3']);
    expect(runScenarios(base())).toEqual(report);
  });

  it('refuses an input outside the published shape', () => {
    const noScenarios = base();
    noScenarios.scenarios = [];
    expect(() => runScenarios(noScenarios)).toThrow();

    const zeroFall = base();
    zeroFall.scenarios = [{ id: 'fall-0', kind: 'deeper_fall', drawdownAtFullEquity: 0 }];
    expect(() => runScenarios(zeroFall)).toThrow();

    const noHoldings = base();
    noHoldings.decision.holdings = [];
    expect(() => runScenarios(noHoldings)).toThrow();

    const badWeight = base();
    const first = badWeight.decision.holdings[0];
    if (first) first.weight = 1.5;
    expect(() => runScenarios(badWeight)).toThrow();

    const badKind = base();
    // A kind the package does not define must not be read as a limit test.
    badKind.scenarios = [{ id: 'x', kind: 'bigger_limit', maxDrawdownTolerance: 0.2 } as never];
    expect(() => runScenarios(badKind)).toThrow();
  });

  it('refuses two tests with the same id', () => {
    const input = base();
    input.scenarios = [
      { id: 'same', kind: 'deeper_fall', drawdownAtFullEquity: 0.2 },
      { id: 'same', kind: 'tighter_limit', maxDrawdownTolerance: 0.05 },
    ];

    expect(() => runScenarios(input)).toThrow();
  });
});

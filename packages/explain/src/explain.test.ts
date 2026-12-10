import { describe, expect, it } from 'vitest';
import { type ExplainInput, explainDecision, reasonCodes } from './index';

function base(): ExplainInput {
  return {
    decision: {
      decisionId: 'decision-001',
      action: 'rebalance',
      orderValueEgp: 250_000,
      holdings: [
        { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: 0.25 },
        { symbol: 'ETEL', assetClass: 'equity', sector: 'telecom', weight: 0.25 },
        { symbol: 'TMGH', assetClass: 'equity', sector: 'real estate', weight: 0.25 },
        { symbol: 'SWDY', assetClass: 'equity', sector: 'industrials', weight: 0.25 },
      ],
      estimatedMaxDrawdown: 0.1348,
    },
    intent: {
      horizonYears: 3,
      maxDrawdownTolerance: 0.15,
      constraints: {
        maxSingleAssetWeight: 0.3,
        maxSectorWeight: 0.6,
        allowedAssetClasses: ['equity', 'cash'],
        excludedSymbols: ['TABL'],
        rebalanceBandPct: 0.05,
      },
    },
    equityDrawdown: { atFullEquity: 0.1348, source: 'data/egx30-synthetic-daily.csv' },
    portfolioValueEgp: 250_000,
  };
}

function codes(input: ExplainInput): string[] {
  return explainDecision(input).reasons.map((reason) => reason.code);
}

function text(input: ExplainInput): string {
  const explanation = explainDecision(input);
  return [
    explanation.headline,
    ...explanation.sections.flatMap((section) => section.sentences),
  ].join(' ');
}

describe('explainDecision', () => {
  it('explains a full-equity portfolio from the tolerance and the measured fall', () => {
    const explanation = explainDecision(base());

    expect(explanation.version).toBe('explain/1');
    expect(explanation.locale).toBe('ar');
    expect(explanation.headline).toContain('100٪');
    expect(explanation.headline).toContain('15٪');
    expect(explanation.headline).toContain('13.5٪');
    expect(codes(base())).toContain('ALL_EQUITY_TOLERANCE_ABOVE_DRAWDOWN');
    expect(codes(base())).toContain('EQUAL_WEIGHTS');
    expect(codes(base())).toContain('DRAWDOWN_UNDER_TOLERANCE');
    expect(codes(base())).toContain('TRADE_AMOUNT');
  });

  it('explains the cash part when the tolerance is below the fall', () => {
    const input = base();
    input.intent.maxDrawdownTolerance = 0.0674;
    input.decision.holdings = input.decision.holdings.map((holding) => ({
      ...holding,
      weight: 0.125,
    }));
    input.decision.holdings.push({
      symbol: 'CASH',
      assetClass: 'cash',
      sector: 'cash',
      weight: 0.5,
    });

    const explanation = explainDecision(input);
    expect(codes(input)).toContain('EQUITY_SHARE_FROM_TOLERANCE');
    expect(codes(input)).toContain('CASH_RESIDUAL_FROM_TOLERANCE');
    expect(explanation.numbers.equityWeight).toBeCloseTo(0.5, 9);
    expect(explanation.numbers.cashWeight).toBeCloseTo(0.5, 9);
    expect(text(input)).toContain('50٪');
  });

  it('says why it holds cash when the caps bind, not the tolerance', () => {
    const input = base();
    input.decision.holdings = [
      { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: 0.05 },
      { symbol: 'ADIB', assetClass: 'equity', sector: 'banks', weight: 0.05 },
      { symbol: 'ETEL', assetClass: 'equity', sector: 'telecom', weight: 0.05 },
      { symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 0.85 },
    ];
    input.intent.constraints.maxSingleAssetWeight = 0.05;
    input.intent.constraints.maxSectorWeight = 0.08;

    const explanation = explainDecision(input);
    expect(codes(input)).toContain('SINGLE_CAP_APPLIED');
    expect(codes(input)).toContain('SECTOR_CAP_APPLIED');
    expect(codes(input)).toContain('CASH_RESIDUAL_FROM_CAPS');
    expect(codes(input)).not.toContain('CASH_RESIDUAL_FROM_TOLERANCE');
    expect(
      explanation.sections.find((section) => section.id === 'limits')?.sentences.join(' '),
    ).toContain('5٪');
  });

  it('explains an all-cash portfolio when equity is not allowed', () => {
    const input = base();
    input.intent.constraints.allowedAssetClasses = ['cash'];
    input.decision.holdings = [{ symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 1 }];
    input.decision.estimatedMaxDrawdown = 0;

    const explanation = explainDecision(input);
    expect(codes(input)).toContain('NO_EQUITY_ALLOWED');
    expect(codes(input)).not.toContain('EQUAL_WEIGHTS');
    expect(explanation.headline).toContain('نقدًا');
    expect(explanation.numbers.equityCount).toBe(0);
  });

  it('states when the decision is above the tolerance instead of hiding it', () => {
    const input = base();
    input.decision.estimatedMaxDrawdown = 0.19;

    const explanation = explainDecision(input);
    expect(codes(input)).toContain('DRAWDOWN_OVER_TOLERANCE');
    expect(codes(input)).not.toContain('DRAWDOWN_UNDER_TOLERANCE');
    expect(
      explanation.sections.find((section) => section.id === 'drawdown')?.sentences.join(' '),
    ).toContain('19٪');
  });

  it('names the excluded symbols and the data source', () => {
    const written = text(base());
    expect(written).toContain('TABL');
    expect(written).toContain('data/egx30-synthetic-daily.csv');
  });

  it('writes Arabic counts, sector names and a full rebuild in Arabic', () => {
    const input = base();
    input.intent.horizonYears = 2;
    input.decision.holdings = [
      { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: 0.25 },
      { symbol: 'ETEL', assetClass: 'equity', sector: 'telecom', weight: 0.25 },
      { symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 0.5 },
    ];

    const written = text(input);
    expect(written).toContain('سهمين');
    expect(written).toContain('سنتين');
    expect(written).toContain('البنوك');
    expect(written).toContain('نبني المحفظة من جديد');
  });

  it('explains a hold without a trade', () => {
    const input = base();
    input.decision.action = 'hold';
    input.decision.orderValueEgp = 0;

    const explanation = explainDecision(input);
    expect(codes(input)).toContain('NO_TRADE');
    expect(explanation.headline).toContain('لا تغيير');
    expect(explanation.numbers.orderValueEgp).toBe(0);
  });

  it('reports the amount that trades in Egyptian pounds', () => {
    const written = text(base());
    expect(written).toContain('250,000 جنيه');
  });

  it('keeps every number it uses in the numbers map', () => {
    const explanation = explainDecision(base());
    const { numbers } = explanation;

    expect(numbers.tolerance).toBe(0.15);
    expect(numbers.drawdown).toBe(0.1348);
    expect(numbers.equityWeight).toBeCloseTo(1, 9);
    expect(numbers.cashWeight).toBe(0);
    expect(numbers.singleCap).toBe(0.3);
    expect(numbers.sectorCap).toBe(0.6);
    expect(numbers.rebalanceBandPct).toBe(0.05);
    expect(numbers.equityCount).toBe(4);
    expect(numbers.portfolioValueEgp).toBe(250_000);

    for (const value of Object.values(numbers)) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });

  it('writes the five sections in a fixed order', () => {
    const ids = explainDecision(base()).sections.map((section) => section.id);
    expect(ids).toEqual(['equity', 'weights', 'limits', 'drawdown', 'trade']);
  });

  it('uses only reason codes it publishes', () => {
    const known = new Set<string>(reasonCodes);
    for (const input of [base(), base()]) {
      for (const reason of explainDecision(input).reasons) {
        expect(known.has(reason.code)).toBe(true);
        expect(reason.sentence.length).toBeGreaterThan(0);
      }
    }
  });

  it('writes Arabic, not machine words, in every sentence', () => {
    const explanation = explainDecision(base());
    for (const sentence of explanation.sections.flatMap((section) => section.sentences)) {
      expect(sentence).toMatch(/[\u0600-\u06FF]/);
    }
    expect(explanation.headline).toMatch(/[\u0600-\u06FF]/);
  });

  it('gives the same text for the same input', () => {
    expect(explainDecision(base())).toEqual(explainDecision(base()));
  });

  it('throws on an input outside the published shape', () => {
    const input = base();
    input.decision.holdings = [];
    expect(() => explainDecision(input)).toThrow();
  });

  it('throws when a weight is not a number', () => {
    const input = base();
    const first = input.decision.holdings[0];
    if (first) first.weight = Number.NaN;
    expect(() => explainDecision(input)).toThrow();
  });
});

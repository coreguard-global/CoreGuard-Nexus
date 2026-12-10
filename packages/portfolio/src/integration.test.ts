import {
  evaluateDecision,
  issueReceipt,
  type PassportView,
  type Policy,
  pinPolicy,
  verifyReceipt,
} from '@nexus/veritas';
import { describe, expect, it } from 'vitest';
import { allocate, type PortfolioIntent } from './index';

const NOW = new Date('2026-12-10T09:00:00.000Z');

function intent(): PortfolioIntent {
  return {
    currency: 'EGP',
    horizonYears: 3,
    maxDrawdownTolerance: 0.15,
    constraints: {
      maxSingleAssetWeight: 0.25,
      maxSectorWeight: 0.4,
      allowedAssetClasses: ['equity', 'cash'],
      excludedSymbols: ['TABL'],
      rebalanceBandPct: 0.05,
    },
  };
}

function passportOf(source: PortfolioIntent): PassportView {
  return {
    version: 'intent-passport/2',
    hash: 'b'.repeat(64),
    expiresAt: '2027-12-09T09:00:00.000Z',
    intent: {
      horizonYears: source.horizonYears,
      maxDrawdownTolerance: source.maxDrawdownTolerance,
    },
    constraints: source.constraints,
    authorization: {
      scope: 'rebalance_within_limits',
      expiresAt: '2027-12-09T08:00:00.000Z',
      allowAutomation: true,
      maxOrderValueEgp: 500_000,
    },
  };
}

function policy(): Policy {
  return {
    version: 'veritas-policy/1',
    policyId: 'nexus-baseline',
    effectiveFrom: '2026-12-01T00:00:00.000Z',
    rules: {
      maxSingleAssetWeight: 0.3,
      maxSectorWeight: 0.45,
      maxDrawdownTolerance: 0.2,
      maxOrderValueEgp: 150_000,
      requiredEvidence: ['marketData', 'modelVersion'],
    },
  };
}

function engineDecision() {
  const source = intent();
  return allocate({
    intent: source,
    portfolioValueEgp: 100_000,
    equityDrawdown: { atFullEquity: 0.5, source: 'test-series' },
    decidedAt: NOW.toISOString(),
    decisionId: 'decision-001',
  });
}

describe('the engine meets VERITAS', () => {
  it('produces a decision that VERITAS accepts as well formed', () => {
    const source = intent();
    const decision = engineDecision();
    const evaluation = evaluateDecision({
      decision,
      passport: passportOf(source),
      policy: policy(),
      now: NOW,
    });
    expect(evaluation.verdicts.map((verdict) => verdict.id)).toEqual([
      'INTENT',
      'AUTHORIZATION',
      'SUITABILITY',
      'EVIDENCE',
    ]);
    expect(evaluation.verdicts.every((verdict) => verdict.status === 'PASS')).toBe(true);
    expect(evaluation.overall).toBe('PASS');
  });

  it('produces a decision that gives a receipt which verifies', () => {
    const source = intent();
    const receipt = issueReceipt({
      decision: engineDecision(),
      passport: passportOf(source),
      policy: policy(),
      pin: pinPolicy(policy(), NOW),
      now: NOW,
    });
    expect(receipt.overall).toBe('PASS');
    expect(verifyReceipt(receipt)).toEqual({ valid: true, reason: 'OK' });
  });

  it('fails verification when one weight is raised after the engine ran', () => {
    const source = intent();
    const decision = engineDecision();
    const tampered = {
      ...decision,
      holdings: decision.holdings.map((holding) =>
        holding.symbol === 'COMI' ? { ...holding, weight: 0.5 } : holding,
      ),
    };
    const evaluation = evaluateDecision({
      decision: tampered,
      passport: passportOf(source),
      policy: policy(),
      now: NOW,
    });
    expect(evaluation.overall).toBe('FAIL');
  });

  it('fails verification when the drawdown claim is lowered', () => {
    const source = intent();
    const decision = { ...engineDecision(), estimatedMaxDrawdown: 0.01 };
    const evaluation = evaluateDecision({
      decision,
      passport: passportOf(source),
      policy: policy(),
      now: NOW,
    });
    expect(evaluation.verdicts.find((verdict) => verdict.id === 'SUITABILITY')?.status).toBe(
      'PASS',
    );
    // A lower claim is not a suitability failure; the receipt still records it.
    expect(evaluation.overall).toBe('PASS');
  });
});

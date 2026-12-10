import { describe, expect, it } from 'vitest';
import {
  type Decision,
  type EvidenceReceipt,
  evaluateDecision,
  hashOf,
  issueReceipt,
  type PassportView,
  type Policy,
  pinPolicy,
  verifyReceipt,
} from './index';

/**
 * VERITAS reads JSON that arrives from another process. These tests send the
 * package the kind of input it will really see: wrong types, missing fields,
 * very large arrays, and the numbers JSON cannot carry.
 *
 * Each test name says what the call does with that input: it throws, or it
 * returns a named reason. Nothing here should ever come back as a PASS.
 */

const NOW = new Date('2026-12-10T09:00:00.000Z');

function passport(): PassportView {
  return {
    version: 'intent-passport/2',
    hash: 'a'.repeat(64),
    expiresAt: '2027-12-09T09:00:00.000Z',
    intent: { horizonYears: 3, maxDrawdownTolerance: 0.15 },
    constraints: {
      maxSingleAssetWeight: 0.25,
      maxSectorWeight: 0.4,
      allowedAssetClasses: ['equity', 'cash'],
      excludedSymbols: [],
      rebalanceBandPct: 0.05,
    },
    authorization: {
      scope: 'rebalance_within_limits',
      expiresAt: '2027-12-09T08:00:00.000Z',
      allowAutomation: true,
      maxOrderValueEgp: 100_000,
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
      requiredEvidence: ['marketData'],
    },
  };
}

function decision(): Decision {
  return {
    decisionId: 'decision-001',
    decidedAt: '2026-12-10T08:30:00.000Z',
    action: 'rebalance',
    automated: true,
    orderValueEgp: 50_000,
    holdings: [
      { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: 0.5 },
      { symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 0.5 },
    ],
    estimatedMaxDrawdown: 0.1,
    rationale: 'Keep half in banks and half in cash.',
    evidence: { marketData: 'egx30-2026-12-08' },
  };
}

/** What the wire really carries: a string, then whatever JSON.parse gives. */
function overTheWire(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

function evaluateWith(value: unknown) {
  return evaluateDecision({
    decision: value as Decision,
    passport: passport(),
    policy: policy(),
    now: NOW,
  });
}

describe('a decision at the runtime boundary', () => {
  it('throws when the decision is not an object', () => {
    // null, a string and an array are all valid JSON, and none is a decision.
    for (const text of ['null', '"rebalance"', '[]']) {
      expect(() => evaluateWith(JSON.parse(text))).toThrow();
    }
  });

  it('throws when a weight arrives as a string', () => {
    // JSON is untyped: "0.5" and 0.5 look alike to a careless reader.
    const holdings = [{ symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: '0.5' }];
    expect(() => evaluateWith({ ...decision(), holdings })).toThrow();
  });

  it('throws when the holdings list is not a list', () => {
    expect(() => evaluateWith({ ...decision(), holdings: 'COMI' })).toThrow();
  });

  it('throws when a required field is missing', () => {
    const { evidence: _dropped, ...withoutEvidence } = decision();
    expect(() => evaluateWith(withoutEvidence)).toThrow();
  });

  it('throws when the decision holds more than 50 lines', () => {
    // The schema caps the list, so a huge array is refused before it is summed.
    const many = Array.from({ length: 1_000 }, () => ({
      symbol: 'COMI',
      assetClass: 'equity',
      sector: 'banks',
      weight: 0.001,
    }));
    expect(() => evaluateWith({ ...decision(), holdings: many })).toThrow();
  });

  it('throws on NaN, which JSON cannot carry but a caller can', () => {
    const holdings = [
      { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: Number.NaN },
    ];
    expect(() => evaluateWith({ ...decision(), holdings })).toThrow();
  });

  it('throws on Infinity, which JSON turns into null', () => {
    const sent = overTheWire({ ...decision(), orderValueEgp: Number.POSITIVE_INFINITY });
    expect((sent as { orderValueEgp: unknown }).orderValueEgp).toBeNull();
    expect(() => evaluateWith(sent)).toThrow();
  });

  it('throws when the passport is missing entirely', () => {
    expect(() =>
      evaluateDecision({
        decision: decision(),
        passport: undefined as unknown as PassportView,
        policy: policy(),
        now: NOW,
      }),
    ).toThrow();
  });
});

describe('a receipt at the runtime boundary', () => {
  function receipt(): EvidenceReceipt {
    return issueReceipt({
      decision: decision(),
      passport: passport(),
      policy: policy(),
      pin: pinPolicy(policy(), NOW),
      now: NOW,
      issuedAt: NOW,
    });
  }

  it('returns INVALID_SHAPE when the receipt is not an object', () => {
    for (const text of ['null', '"veritas-receipt/1"', '[]']) {
      expect(verifyReceipt(JSON.parse(text))).toEqual({ valid: false, reason: 'INVALID_SHAPE' });
    }
  });

  it('returns VERSION_UNSUPPORTED for a version it does not know', () => {
    expect(verifyReceipt({ ...receipt(), version: 'veritas-receipt/9' })).toEqual({
      valid: false,
      reason: 'VERSION_UNSUPPORTED',
    });
  });

  it('returns INVALID_SHAPE when a hash is not a hash', () => {
    const good = receipt();
    for (const hash of [42, null, 'not-a-digest']) {
      expect(verifyReceipt({ ...good, hash })).toEqual({
        valid: false,
        reason: 'INVALID_SHAPE',
      });
    }
    expect(verifyReceipt({ ...good, decisionHash: 'not-a-digest' })).toEqual({
      valid: false,
      reason: 'INVALID_SHAPE',
    });
  });

  it('returns INVALID_SHAPE when a field is missing', () => {
    const { decisionId: _dropped, ...body } = receipt();
    expect(verifyReceipt({ ...body, hash: hashOf(body) })).toEqual({
      valid: false,
      reason: 'INVALID_SHAPE',
    });
  });

  it('returns INVALID_SHAPE for 1,000 verdicts', () => {
    const good = receipt();
    const many = Array.from({ length: 1_000 }, () => good.verdicts[0]);
    const { hash: _dropped, ...rest } = { ...good, verdicts: many };
    expect(verifyReceipt({ ...rest, hash: hashOf(rest) })).toEqual({
      valid: false,
      reason: 'INVALID_SHAPE',
    });
  });

  it('returns INVALID_SHAPE when the receipt carries a field it does not define', () => {
    // A receipt with an extra field is not the receipt we issued.
    expect(verifyReceipt(overTheWire({ ...receipt(), approvedBy: 'someone' }))).toEqual({
      valid: false,
      reason: 'INVALID_SHAPE',
    });
  });
});

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  canonicalize,
  type Decision,
  type EvidenceReceipt,
  evaluateDecision,
  hashDecision,
  hashOf,
  hashPolicy,
  issueReceipt,
  type PassportView,
  type Policy,
  pinPolicy,
  verifyPolicyPin,
  verifyReceipt,
} from './index';

const NOW = new Date('2026-12-10T09:00:00.000Z');

function samplePassport(): PassportView {
  return {
    version: 'intent-passport/2',
    hash: 'a'.repeat(64),
    expiresAt: '2027-12-09T09:00:00.000Z',
    intent: { horizonYears: 3, maxDrawdownTolerance: 0.15 },
    constraints: {
      maxSingleAssetWeight: 0.25,
      maxSectorWeight: 0.4,
      allowedAssetClasses: ['equity', 'sukuk', 'cash'],
      excludedSymbols: ['TABL'],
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

function samplePolicy(): Policy {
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

function sampleDecision(): Decision {
  return {
    decisionId: 'decision-001',
    decidedAt: '2026-12-10T08:30:00.000Z',
    action: 'rebalance',
    automated: true,
    orderValueEgp: 50_000,
    holdings: [
      { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: 0.2 },
      { symbol: 'ETEL', assetClass: 'equity', sector: 'telecom', weight: 0.2 },
      { symbol: 'SUGR', assetClass: 'equity', sector: 'food', weight: 0.2 },
      { symbol: 'EGB-3Y', assetClass: 'sukuk', sector: 'sovereign', weight: 0.2 },
      { symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 0.2 },
    ],
    estimatedMaxDrawdown: 0.12,
    rationale: 'Rebalance to the target weights after the monthly review.',
    evidence: { marketData: 'egx30-2026-12-08', modelVersion: 'portfolio/0.1.0' },
  };
}

function evaluate(overrides: {
  decision?: Partial<Decision>;
  passport?: Partial<PassportView>;
  policy?: Partial<Policy>;
}) {
  return evaluateDecision({
    decision: { ...sampleDecision(), ...overrides.decision },
    passport: { ...samplePassport(), ...overrides.passport },
    policy: { ...samplePolicy(), ...overrides.policy },
    now: NOW,
  });
}

function statusOf(evaluation: ReturnType<typeof evaluate>, id: string): string | undefined {
  return evaluation.verdicts.find((verdict) => verdict.id === id)?.status;
}

function codesOf(evaluation: ReturnType<typeof evaluate>, id: string): string[] {
  const verdict = evaluation.verdicts.find((entry) => entry.id === id);
  return verdict ? verdict.findings.map((finding) => finding.code) : [];
}

describe('evaluateDecision', () => {
  it('passes all four verdicts for a decision inside the limits', () => {
    const evaluation = evaluate({});
    expect(evaluation.verdicts.map((verdict) => verdict.id)).toEqual([
      'INTENT',
      'AUTHORIZATION',
      'SUITABILITY',
      'EVIDENCE',
    ]);
    expect(evaluation.verdicts.every((verdict) => verdict.status === 'PASS')).toBe(true);
    expect(evaluation.overall).toBe('PASS');
  });

  it('fails INTENT when one asset is above the limit', () => {
    const decision = sampleDecision();
    decision.holdings[0] = { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: 0.3 };
    const evaluation = evaluate({ decision });
    expect(statusOf(evaluation, 'INTENT')).toBe('FAIL');
    expect(codesOf(evaluation, 'INTENT')).toContain('SINGLE_ASSET_LIMIT');
    expect(evaluation.overall).toBe('FAIL');
  });

  it('uses the stricter of the passport limit and the policy limit', () => {
    const policy = samplePolicy();
    policy.rules.maxSingleAssetWeight = 0.15;
    const evaluation = evaluate({ policy });
    expect(codesOf(evaluation, 'INTENT')).toContain('SINGLE_ASSET_LIMIT');
  });

  it('fails INTENT when a sector is above the limit', () => {
    const decision = sampleDecision();
    decision.holdings = [
      { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: 0.2 },
      { symbol: 'ADIB', assetClass: 'equity', sector: 'banks', weight: 0.25 },
      { symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 0.55 },
    ];
    const evaluation = evaluate({ decision });
    expect(codesOf(evaluation, 'INTENT')).toContain('SECTOR_LIMIT');
  });

  it('does not apply the single-asset or sector cap to cash', () => {
    const decision = sampleDecision();
    decision.holdings = [
      { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: 0.2 },
      { symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 0.8 },
    ];
    const evaluation = evaluate({ decision });
    expect(codesOf(evaluation, 'INTENT')).not.toContain('SINGLE_ASSET_LIMIT');
    expect(codesOf(evaluation, 'INTENT')).not.toContain('SECTOR_LIMIT');
    expect(statusOf(evaluation, 'INTENT')).toBe('PASS');
  });

  it('fails INTENT when a symbol is excluded', () => {
    const decision = sampleDecision();
    decision.holdings[0] = { symbol: 'TABL', assetClass: 'equity', sector: 'banks', weight: 0.2 };
    const evaluation = evaluate({ decision });
    expect(codesOf(evaluation, 'INTENT')).toContain('SYMBOL_EXCLUDED');
  });

  it('fails INTENT when an asset class is not allowed', () => {
    const decision = sampleDecision();
    decision.holdings[4] = { symbol: 'GOLD', assetClass: 'gold', sector: 'metals', weight: 0.2 };
    const evaluation = evaluate({ decision });
    expect(codesOf(evaluation, 'INTENT')).toContain('ASSET_CLASS_NOT_ALLOWED');
  });

  it('fails INTENT when the weights do not add up to one', () => {
    const decision = sampleDecision();
    decision.holdings[4] = { symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 0.1 };
    const evaluation = evaluate({ decision });
    expect(codesOf(evaluation, 'INTENT')).toContain('WEIGHTS_NOT_NORMALISED');
  });

  it('fails AUTHORIZATION when the scope is advisory only', () => {
    const passport = samplePassport();
    passport.authorization.scope = 'advisory_only';
    const evaluation = evaluate({ passport });
    expect(statusOf(evaluation, 'AUTHORIZATION')).toBe('FAIL');
    expect(codesOf(evaluation, 'AUTHORIZATION')).toContain('SCOPE_EXCEEDED');
  });

  it('fails AUTHORIZATION when a buy is outside the rebalance scope', () => {
    const evaluation = evaluate({ decision: { action: 'buy' } });
    expect(codesOf(evaluation, 'AUTHORIZATION')).toContain('SCOPE_EXCEEDED');
  });

  it('fails AUTHORIZATION when the order value is above the limit', () => {
    const evaluation = evaluate({ decision: { orderValueEgp: 120_000 } });
    expect(codesOf(evaluation, 'AUTHORIZATION')).toContain('ORDER_VALUE_LIMIT');
  });

  it('fails AUTHORIZATION when automation is not allowed', () => {
    const passport = samplePassport();
    passport.authorization.allowAutomation = false;
    const evaluation = evaluate({ passport });
    expect(codesOf(evaluation, 'AUTHORIZATION')).toContain('AUTOMATION_NOT_ALLOWED');
  });

  it('fails AUTHORIZATION when the authorization has expired', () => {
    const passport = samplePassport();
    passport.authorization.expiresAt = '2026-12-01T08:00:00.000Z';
    const evaluation = evaluate({ passport });
    expect(codesOf(evaluation, 'AUTHORIZATION')).toContain('AUTHORIZATION_EXPIRED');
  });

  it('fails AUTHORIZATION when the passport has expired', () => {
    const passport = samplePassport();
    passport.expiresAt = '2026-12-01T08:00:00.000Z';
    const evaluation = evaluate({ passport });
    expect(codesOf(evaluation, 'AUTHORIZATION')).toContain('PASSPORT_EXPIRED');
  });

  it('fails SUITABILITY when the estimated drawdown is above the tolerance', () => {
    const evaluation = evaluate({ decision: { estimatedMaxDrawdown: 0.18 } });
    expect(statusOf(evaluation, 'SUITABILITY')).toBe('FAIL');
    expect(codesOf(evaluation, 'SUITABILITY')).toContain('DRAWDOWN_LIMIT');
  });

  it('asks for review when the horizon is short and the decision holds equity', () => {
    const passport = samplePassport();
    passport.intent.horizonYears = 0.5;
    const evaluation = evaluate({ passport });
    expect(statusOf(evaluation, 'SUITABILITY')).toBe('REVIEW');
    expect(evaluation.overall).toBe('REVIEW');
  });

  it('fails EVIDENCE when a required input is missing', () => {
    const decision = sampleDecision();
    decision.evidence = { marketData: 'egx30-2026-12-08' };
    const evaluation = evaluate({ decision });
    expect(statusOf(evaluation, 'EVIDENCE')).toBe('FAIL');
    expect(codesOf(evaluation, 'EVIDENCE')).toContain('EVIDENCE_MISSING');
  });

  it('fails EVIDENCE when a required input is empty', () => {
    const decision = sampleDecision();
    decision.evidence = { marketData: 'egx30-2026-12-08', modelVersion: '  ' };
    const evaluation = evaluate({ decision });
    expect(codesOf(evaluation, 'EVIDENCE')).toContain('EVIDENCE_MISSING');
  });

  it('lets FAIL win over REVIEW', () => {
    const passport = samplePassport();
    passport.intent.horizonYears = 0.5;
    const evaluation = evaluate({ passport, decision: { estimatedMaxDrawdown: 0.18 } });
    expect(evaluation.overall).toBe('FAIL');
  });

  it('rejects a malformed decision instead of passing it', () => {
    const decision = sampleDecision();
    decision.holdings[0] = {
      symbol: 'COMI',
      assetClass: 'equity',
      sector: 'banks',
      weight: Number.NaN,
    };
    // A NaN weight is false against every limit, so it would read as a PASS.
    expect(() => evaluate({ decision })).toThrow();
  });

  it('rejects a decision outside the published shape', () => {
    const decision = { ...sampleDecision(), holdings: [] };
    expect(() => evaluate({ decision })).toThrow();
  });
});

describe('policy pin', () => {
  it('gives the same hash for the same policy', () => {
    expect(hashPolicy(samplePolicy())).toBe(hashPolicy(samplePolicy()));
    expect(hashPolicy(samplePolicy())).toMatch(/^[0-9a-f]{64}$/);
  });

  it('pins the policy id, version and hash', () => {
    const pin = pinPolicy(samplePolicy(), NOW);
    expect(pin).toEqual({
      policyId: 'nexus-baseline',
      version: 'veritas-policy/1',
      hash: hashPolicy(samplePolicy()),
      pinnedAt: '2026-12-10T09:00:00.000Z',
    });
  });

  it('accepts a policy that matches its pin', () => {
    const policy = samplePolicy();
    expect(verifyPolicyPin(policy, pinPolicy(policy, NOW))).toEqual({ valid: true, reason: 'OK' });
  });

  it('catches a rule changed after the pin', () => {
    const policy = samplePolicy();
    const pin = pinPolicy(policy, NOW);
    policy.rules.maxSingleAssetWeight = 0.5;
    expect(verifyPolicyPin(policy, pin)).toEqual({ valid: false, reason: 'HASH_MISMATCH' });
  });

  it('catches a different policy id', () => {
    const policy = samplePolicy();
    const pin = pinPolicy(policy, NOW);
    policy.policyId = 'other-policy';
    expect(verifyPolicyPin(policy, pin)).toEqual({ valid: false, reason: 'POLICY_ID_MISMATCH' });
  });

  it('catches a different policy version', () => {
    const policy = samplePolicy();
    const pin = pinPolicy(policy, NOW);
    const moved = { ...policy, version: 'veritas-policy/2' } as unknown as Policy;
    expect(verifyPolicyPin(moved, pin)).toEqual({ valid: false, reason: 'VERSION_MISMATCH' });
  });
});

describe('evidence receipt', () => {
  function issue(): EvidenceReceipt {
    return issueReceipt({
      decision: sampleDecision(),
      passport: samplePassport(),
      policy: samplePolicy(),
      pin: pinPolicy(samplePolicy(), NOW),
      now: NOW,
    });
  }

  it('records the four verdicts and the three hashes', () => {
    const receipt = issue();
    expect(receipt.version).toBe('veritas-receipt/1');
    expect(receipt.overall).toBe('PASS');
    expect(receipt.verdicts).toHaveLength(4);
    expect(receipt.decisionHash).toBe(hashDecision(sampleDecision()));
    expect(receipt.policyHash).toBe(hashPolicy(samplePolicy()));
    expect(receipt.passportHash).toBe(samplePassport().hash);
    expect(receipt.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('verifies a fresh receipt', () => {
    expect(verifyReceipt(issue())).toEqual({ valid: true, reason: 'OK' });
  });

  it('is deterministic for the same inputs and time', () => {
    expect(issue().hash).toBe(issue().hash);
  });

  it('catches a verdict edited after issue', () => {
    const receipt = issue();
    const tampered: EvidenceReceipt = {
      ...receipt,
      verdicts: receipt.verdicts.map((verdict) =>
        verdict.id === 'INTENT' ? { ...verdict, status: 'FAIL' } : verdict,
      ),
    };
    expect(verifyReceipt(tampered)).toEqual({ valid: false, reason: 'HASH_MISMATCH' });
  });

  it('catches an overall status that disagrees with the verdicts', () => {
    const receipt = issueReceipt({
      decision: sampleDecision(),
      passport: samplePassport(),
      policy: samplePolicy(),
      now: NOW,
      issuedAt: NOW,
    });
    const failed = issueReceipt({
      decision: { ...sampleDecision(), estimatedMaxDrawdown: 0.19 },
      passport: samplePassport(),
      policy: samplePolicy(),
      now: NOW,
      issuedAt: NOW,
    });
    expect(failed.overall).toBe('FAIL');

    const { hash: _hash, ...body } = failed;
    const forged = { ...body, overall: 'PASS' as const };
    const forgedHash = createHash('sha256').update(canonicalize(forged), 'utf8').digest('hex');
    expect(verifyReceipt({ ...forged, hash: forgedHash })).toEqual({
      valid: false,
      reason: 'OVERALL_MISMATCH',
    });
    expect(receipt.overall).toBe('PASS');
  });

  it('rejects an unknown receipt version', () => {
    const receipt = issue();
    const future = { ...receipt, version: 'veritas-receipt/2' } as unknown as EvidenceReceipt;
    expect(verifyReceipt(future)).toEqual({ valid: false, reason: 'VERSION_UNSUPPORTED' });
  });

  it('records a policy that does not match its pin as a failed EVIDENCE verdict', () => {
    const policy = samplePolicy();
    const pin = pinPolicy(policy, NOW);
    policy.rules.maxOrderValueEgp = 900_000;
    const receipt = issueReceipt({
      decision: sampleDecision(),
      passport: samplePassport(),
      policy,
      pin,
      now: NOW,
    });
    const evidence = receipt.verdicts.find((verdict) => verdict.id === 'EVIDENCE');
    expect(evidence?.status).toBe('FAIL');
    expect(evidence?.findings.map((finding) => finding.code)).toContain('POLICY_PIN_MISMATCH');
    expect(receipt.overall).toBe('FAIL');
    expect(verifyReceipt(receipt)).toEqual({ valid: true, reason: 'OK' });
  });

  it('rejects a verdict that claims PASS over its own FAIL finding', () => {
    const failed = issueReceipt({
      decision: { ...sampleDecision(), estimatedMaxDrawdown: 0.19 },
      passport: samplePassport(),
      policy: samplePolicy(),
      now: NOW,
      issuedAt: NOW,
    });
    const { hash: _hash, ...body } = failed;
    const claimsPass = {
      ...body,
      verdicts: body.verdicts.map((verdict) =>
        verdict.id === 'SUITABILITY' ? { ...verdict, status: 'PASS' as const } : verdict,
      ),
    };
    const forged = { ...claimsPass, hash: hashOf(claimsPass) };
    expect(verifyReceipt(forged)).toEqual({ valid: false, reason: 'VERDICT_MISMATCH' });
  });

  it('rejects a receipt that reports the same verdict twice', () => {
    const receipt = issue();
    const { hash: _hash, ...body } = receipt;
    const repeated = {
      ...body,
      verdicts: body.verdicts.map((verdict) => ({ ...verdict, id: 'INTENT' as const })),
    };
    const forged = { ...repeated, hash: hashOf(repeated) };
    expect(verifyReceipt(forged)).toEqual({ valid: false, reason: 'VERDICT_MISMATCH' });
  });
});

describe('canonicalize', () => {
  it('sorts keys and keeps array order', () => {
    expect(canonicalize({ b: 1, a: [2, 1] })).toBe('{"a":[2,1],"b":1}');
  });
});

import { describe, expect, it } from 'vitest';
import {
  createKeyPair,
  type Decision,
  type EvidenceReceipt,
  hashOf,
  issueReceipt,
  type PassportView,
  type Policy,
  type PublicKeyEntry,
  pinPolicy,
  sign,
  verifySignature,
  verifySignedReceipt,
} from './index';

const NOW = new Date('2026-12-10T09:00:00.000Z');

const issuerPair = createKeyPair();
const verifierPair = createKeyPair();
const otherPair = createKeyPair();

function keyList(): PublicKeyEntry[] {
  return [
    {
      keyId: 'issuer-2026-12',
      role: 'issuer',
      algorithm: 'ed25519',
      publicKey: issuerPair.publicKey,
      validFrom: '2026-12-01T00:00:00.000Z',
      validTo: '2027-12-01T00:00:00.000Z',
    },
    {
      keyId: 'verifier-2026-12',
      role: 'verifier',
      algorithm: 'ed25519',
      publicKey: verifierPair.publicKey,
      validFrom: '2026-12-01T00:00:00.000Z',
      validTo: '2027-12-01T00:00:00.000Z',
    },
  ];
}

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
    // Inside the caps, so the receipt this test signs is a PASS.
    holdings: [
      { symbol: 'COMI', assetClass: 'equity', sector: 'banks', weight: 0.2 },
      { symbol: 'ETEL', assetClass: 'equity', sector: 'telecom', weight: 0.2 },
      { symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 0.6 },
    ],
    estimatedMaxDrawdown: 0.1,
    rationale: 'Hold 40% in EGX equities and 60% in cash.',
    evidence: { marketData: 'egx30-2026-12-08' },
  };
}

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

describe('a signed passport', () => {
  it('checks against the issuer public key', () => {
    const signed = sign(passport(), { privateKey: issuerPair.privateKey, keyId: 'issuer-2026-12' });

    expect(verifySignature(signed, keyList(), { role: 'issuer', now: NOW })).toEqual({
      valid: true,
      reason: 'OK',
    });
  });

  it('fails when a constraint is edited after signing', () => {
    const signed = sign(passport(), { privateKey: issuerPair.privateKey, keyId: 'issuer-2026-12' });
    const edited = {
      ...signed,
      payload: {
        ...passport(),
        constraints: { ...passport().constraints, maxSingleAssetWeight: 1 },
      },
    };

    expect(verifySignature(edited, keyList(), { role: 'issuer', now: NOW })).toEqual({
      valid: false,
      reason: 'SIGNATURE_INVALID',
    });
  });

  it('fails when the key id is not in the list', () => {
    const signed = sign(passport(), { privateKey: issuerPair.privateKey, keyId: 'issuer-2025-01' });

    expect(verifySignature(signed, keyList(), { role: 'issuer', now: NOW })).toEqual({
      valid: false,
      reason: 'KEY_UNKNOWN',
    });
  });

  it('fails when a verifier key claims to be an issuer', () => {
    // The key is known and the signature is good, but the role is wrong.
    const signed = sign(passport(), {
      privateKey: verifierPair.privateKey,
      keyId: 'verifier-2026-12',
    });

    expect(verifySignature(signed, keyList(), { role: 'issuer', now: NOW })).toEqual({
      valid: false,
      reason: 'KEY_WRONG_ROLE',
    });
  });

  it('fails after the key window closes', () => {
    const signed = sign(passport(), { privateKey: issuerPair.privateKey, keyId: 'issuer-2026-12' });
    const later = new Date('2028-01-01T00:00:00.000Z');

    expect(verifySignature(signed, keyList(), { role: 'issuer', now: later })).toEqual({
      valid: false,
      reason: 'KEY_EXPIRED',
    });
  });

  it('fails when another key pair signed it under a known key id', () => {
    const signed = sign(passport(), { privateKey: otherPair.privateKey, keyId: 'issuer-2026-12' });

    expect(verifySignature(signed, keyList(), { role: 'issuer', now: NOW })).toEqual({
      valid: false,
      reason: 'SIGNATURE_INVALID',
    });
  });
});

describe('an envelope that is not an envelope', () => {
  it('returns INVALID_SHAPE when it is not an object', () => {
    for (const value of [null, 'issuer-2026-12', [], 7]) {
      expect(verifySignature(value, keyList(), { role: 'issuer', now: NOW })).toEqual({
        valid: false,
        reason: 'INVALID_SHAPE',
      });
    }
  });

  it('returns INVALID_SHAPE when a field is missing or wrong', () => {
    const signed = sign(passport(), { privateKey: issuerPair.privateKey, keyId: 'issuer-2026-12' });

    for (const broken of [
      { ...signed, algorithm: 'rsa' },
      { ...signed, keyId: undefined },
      { ...signed, sig: undefined },
      { payload: signed.payload, keyId: signed.keyId, algorithm: 'ed25519' },
    ]) {
      expect(verifySignature(broken, keyList(), { role: 'issuer', now: NOW })).toEqual({
        valid: false,
        reason: 'INVALID_SHAPE',
      });
    }
  });

  it('returns SIGNATURE_INVALID when the signature is not 64 bytes', () => {
    const signed = sign(passport(), { privateKey: issuerPair.privateKey, keyId: 'issuer-2026-12' });

    expect(
      verifySignature({ ...signed, sig: 'AAAA' }, keyList(), { role: 'issuer', now: NOW }),
    ).toEqual({ valid: false, reason: 'SIGNATURE_INVALID' });
  });
});

describe('a signed receipt', () => {
  function signedReceipt() {
    return sign(receipt(), { privateKey: verifierPair.privateKey, keyId: 'verifier-2026-12' });
  }

  it('checks the signature and then the receipt', () => {
    expect(verifySignedReceipt(signedReceipt(), keyList(), NOW)).toEqual({
      valid: true,
      reason: 'OK',
    });
  });

  it('stops at the signature when a verdict is edited', () => {
    const signed = signedReceipt();
    const body = signed.payload as EvidenceReceipt;
    const edited = {
      ...signed,
      payload: {
        ...body,
        verdicts: body.verdicts.map((verdict) =>
          verdict.id === 'INTENT' ? { ...verdict, status: 'FAIL' as const } : verdict,
        ),
      },
    };

    expect(verifySignedReceipt(edited, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'SIGNATURE_INVALID',
    });
  });

  it('reports the receipt reason when the signature is good but the body is not', () => {
    // Correctly signed, but a verdict claims PASS over its own FAIL finding.
    const body = receipt();
    const broken = {
      ...body,
      verdicts: body.verdicts.map((verdict) =>
        verdict.id === 'INTENT'
          ? { ...verdict, findings: [{ code: 'SECTOR_LIMIT', message: 'x', severity: 'FAIL' }] }
          : verdict,
      ),
    };
    // A fresh hash, so the body is consistent and only the status rule fails.
    const { hash: _dropped, ...rest } = broken as EvidenceReceipt & { hash?: string };
    const signed = sign(
      { ...rest, hash: hashOf(rest) },
      { privateKey: verifierPair.privateKey, keyId: 'verifier-2026-12' },
    );

    expect(verifySignedReceipt(signed, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'VERDICT_MISMATCH',
    });
  });

  it('refuses a receipt signed by the issuer key', () => {
    const signed = sign(receipt(), { privateKey: issuerPair.privateKey, keyId: 'issuer-2026-12' });

    expect(verifySignedReceipt(signed, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'KEY_WRONG_ROLE',
    });
  });
});

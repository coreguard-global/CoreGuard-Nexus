import { describe, expect, it } from 'vitest';
import {
  createKeyPair,
  hashOf,
  type PassportBody,
  type PassportView,
  type PublicKeyEntry,
  sign,
  signPassport,
  verifySignedPassport,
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

/** A passport body as @nexus/intent writes it, without the hash. */
function body(): PassportBody & { issuedAt: string } {
  return {
    version: 'intent-passport/2',
    issuedAt: '2026-12-09T09:00:00.000Z',
    expiresAt: '2027-12-09T09:00:00.000Z',
    intent: { horizonYears: 3, maxDrawdownTolerance: 0.15 },
    constraints: {
      maxSingleAssetWeight: 0.25,
      maxSectorWeight: 0.4,
      allowedAssetClasses: ['equity', 'cash'],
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

function passport(): PassportView {
  const value = body();
  return { ...value, hash: hashOf(value) } as PassportView;
}

describe('a passport signed by its issuer', () => {
  it('checks origin and integrity together', () => {
    const signed = signPassport(passport(), {
      privateKey: issuerPair.privateKey,
      keyId: 'issuer-2026-12',
    });

    expect(signed.hash).toBe(passport().hash);
    expect(verifySignedPassport(signed, keyList(), NOW)).toEqual({ valid: true, reason: 'OK' });
  });

  it('covers the body, not the hash', () => {
    const signed = signPassport(passport(), {
      privateKey: issuerPair.privateKey,
      keyId: 'issuer-2026-12',
    });

    expect(signed.payload).not.toHaveProperty('hash');
    expect(signed.payload.constraints.maxSingleAssetWeight).toBe(0.25);
  });

  it('gives the same signature for the same passport', () => {
    const options = { privateKey: issuerPair.privateKey, keyId: 'issuer-2026-12' };
    expect(signPassport(passport(), options).sig).toBe(signPassport(passport(), options).sig);
  });
});

describe('a passport edited after signature', () => {
  it('fails when a constraint is raised', () => {
    const signed = signPassport(passport(), {
      privateKey: issuerPair.privateKey,
      keyId: 'issuer-2026-12',
    });
    const edited = {
      ...signed,
      payload: {
        ...signed.payload,
        constraints: { ...signed.payload.constraints, maxSingleAssetWeight: 1 },
      },
    };

    expect(verifySignedPassport(edited, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'SIGNATURE_INVALID',
    });
  });

  it('fails when the forger recomputes the hash too', () => {
    // The forger edits the body and gives it a correct new hash. The hash now
    // matches the body, but the signature was made over the old body.
    const signed = signPassport(passport(), {
      privateKey: issuerPair.privateKey,
      keyId: 'issuer-2026-12',
    });
    const editedBody = {
      ...signed.payload,
      intent: { ...signed.payload.intent, maxDrawdownTolerance: 0.9 },
    };
    const rehashed = { ...signed, payload: editedBody, hash: hashOf(editedBody) };

    expect(verifySignedPassport(rehashed, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'SIGNATURE_INVALID',
    });
  });

  it('fails when a valid signature travels with the wrong hash', () => {
    const signed = signPassport(passport(), {
      privateKey: issuerPair.privateKey,
      keyId: 'issuer-2026-12',
    });
    const swapped = { ...signed, hash: 'b'.repeat(64) };

    expect(verifySignedPassport(swapped, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'HASH_MISMATCH',
    });
  });
});

describe('a passport that claims the wrong origin', () => {
  it('fails when the verifier key signed it', () => {
    const signed = signPassport(passport(), {
      privateKey: verifierPair.privateKey,
      keyId: 'verifier-2026-12',
    });

    expect(verifySignedPassport(signed, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'KEY_WRONG_ROLE',
    });
  });

  it('fails when another key pair signs under a known issuer id', () => {
    const signed = {
      ...signPassport(passport(), { privateKey: otherPair.privateKey, keyId: 'issuer-2026-12' }),
    };

    expect(verifySignedPassport(signed, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'SIGNATURE_INVALID',
    });
  });

  it('fails on an unknown issuer id and on a closed key window', () => {
    const unknown = signPassport(passport(), {
      privateKey: issuerPair.privateKey,
      keyId: 'issuer-2025-01',
    });
    expect(verifySignedPassport(unknown, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'KEY_UNKNOWN',
    });

    const known = signPassport(passport(), {
      privateKey: issuerPair.privateKey,
      keyId: 'issuer-2026-12',
    });
    expect(verifySignedPassport(known, keyList(), new Date('2028-01-01T00:00:00.000Z'))).toEqual({
      valid: false,
      reason: 'KEY_EXPIRED',
    });
  });

  it('fails when a forger wraps a passport in a plain envelope', () => {
    // The forger built the passport and its hash. No signature exists, so the
    // origin claim fails. This is the case the hash alone could not catch.
    const forged = sign(passport(), { privateKey: otherPair.privateKey, keyId: 'issuer-2026-12' });

    expect(verifySignedPassport(forged, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'SIGNATURE_INVALID',
    });
  });
});

describe('a signed passport with a broken shape', () => {
  const options = { privateKey: issuerPair.privateKey, keyId: 'issuer-2026-12' };

  it('returns INVALID_SHAPE when the hash is not 64 hex characters', () => {
    for (const hash of ['', 'xyz', 'a'.repeat(63)]) {
      const signed = { ...signPassport(passport(), options), hash };
      expect(verifySignedPassport(signed, keyList(), NOW)).toEqual({
        valid: false,
        reason: 'INVALID_SHAPE',
      });
    }
  });

  it('returns INVALID_SHAPE when the hash field is missing', () => {
    const { hash: _dropped, ...signed } = signPassport(passport(), options);
    expect(verifySignedPassport(signed, keyList(), NOW)).toEqual({
      valid: false,
      reason: 'INVALID_SHAPE',
    });
  });

  it('returns INVALID_SHAPE when the body is not a passport', () => {
    const signed = sign({ hello: 'world' }, options);
    expect(
      verifySignedPassport({ ...signed, hash: hashOf({ hello: 'world' }) }, keyList(), NOW),
    ).toEqual({ valid: false, reason: 'INVALID_SHAPE' });
  });

  it('returns INVALID_SHAPE for a value that is not an envelope', () => {
    for (const value of [null, 'issuer-2026-12', [], 7]) {
      expect(verifySignedPassport(value, keyList(), NOW)).toEqual({
        valid: false,
        reason: 'INVALID_SHAPE',
      });
    }
  });
});

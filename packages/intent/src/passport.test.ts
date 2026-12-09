import { describe, expect, it } from 'vitest';
import {
  canonicalize,
  createPassport,
  diffPassports,
  IntentValidationError,
  type Passport,
  type PassportInput,
  validateIntent,
  verifyPassport,
} from './index';

const ISSUED_AT = new Date('2026-12-09T09:00:00.000Z');

function sampleInput(): PassportInput {
  return {
    intent: {
      subjectId: 'investor-001',
      currency: 'EGP',
      horizonYears: 3,
      goals: [
        {
          id: 'goal-education',
          label: 'Education fund',
          targetAmountEgp: 250_000,
          targetDate: '2029-09-01',
          priority: 'essential',
        },
      ],
      riskTolerance: 2,
      maxDrawdownTolerance: 0.15,
      capacityBasis: { incomeStability: 'stable', emergencyFundMonths: 6 },
      liquidity: { reserveAmountEgp: 50_000, reserveMonths: 6 },
      experience: 'basic',
    },
    constraints: {
      maxSingleAssetWeight: 0.25,
      maxSectorWeight: 0.4,
      allowedAssetClasses: ['equity', 'sukuk', 'cash'],
      excludedSymbols: ['TABL'],
      rebalanceBandPct: 0.05,
    },
    authorization: {
      scope: 'rebalance_within_limits',
      grantedAt: '2026-12-09T08:00:00.000Z',
      expiresAt: '2027-12-09T08:00:00.000Z',
      allowAutomation: true,
      maxOrderValueEgp: 100_000,
    },
  };
}

function freshPassport(): Passport {
  return createPassport(sampleInput(), { issuedAt: ISSUED_AT, ttlDays: 365 });
}

describe('createPassport', () => {
  it('returns a passport with a SHA-256 hash', () => {
    const passport = freshPassport();
    expect(passport.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(passport.version).toBe('intent-passport/1');
    expect(passport.expiresAt).toBe('2027-12-09T09:00:00.000Z');
  });

  it('is deterministic for the same input and time', () => {
    expect(freshPassport().hash).toBe(freshPassport().hash);
  });

  it('does not depend on key order', () => {
    const input = sampleInput();
    const reordered: PassportInput = {
      authorization: input.authorization,
      constraints: input.constraints,
      intent: input.intent,
    };
    const left = createPassport(input, { issuedAt: ISSUED_AT });
    const right = createPassport(reordered, { issuedAt: ISSUED_AT });
    expect(right.hash).toBe(left.hash);
  });

  it('changes the hash when one constraint changes', () => {
    const input = sampleInput();
    input.constraints.maxSingleAssetWeight = 0.3;
    const changed = createPassport(input, { issuedAt: ISSUED_AT });
    expect(changed.hash).not.toBe(freshPassport().hash);
  });

  it('changes the hash when the capacity basis changes', () => {
    const input = sampleInput();
    input.intent.capacityBasis.emergencyFundMonths = 2;
    const changed = createPassport(input, { issuedAt: ISSUED_AT });
    expect(changed.hash).not.toBe(freshPassport().hash);
  });

  it('rejects an empty goal list with a path', () => {
    const input = sampleInput();
    input.intent.goals = [];
    expect(() => createPassport(input, { issuedAt: ISSUED_AT })).toThrow(IntentValidationError);
    try {
      createPassport(input, { issuedAt: ISSUED_AT });
    } catch (error) {
      const issues = (error as IntentValidationError).issues;
      expect(issues.map((issue) => issue.path)).toContain('intent.goals');
    }
  });

  it('rejects a risk tolerance outside 1 to 5', () => {
    const input = sampleInput();
    input.intent.riskTolerance = 9;
    expect(() => createPassport(input, { issuedAt: ISSUED_AT })).toThrow(IntentValidationError);
  });

  it('rejects a weight above 1', () => {
    const input = sampleInput();
    input.constraints.maxSingleAssetWeight = 1.5;
    expect(() => createPassport(input, { issuedAt: ISSUED_AT })).toThrow(IntentValidationError);
  });

  it('rejects an emergency fund longer than 36 months', () => {
    const input = sampleInput();
    input.intent.capacityBasis.emergencyFundMonths = 40;
    expect(() => createPassport(input, { issuedAt: ISSUED_AT })).toThrow(IntentValidationError);
  });

  it('rejects an unknown income stability', () => {
    const input = sampleInput();
    (input.intent.capacityBasis as { incomeStability: string }).incomeStability = 'sometimes';
    expect(() => createPassport(input, { issuedAt: ISSUED_AT })).toThrow(IntentValidationError);
  });
});

describe('validateIntent', () => {
  it('accepts a good input and returns the parsed value', () => {
    const result = validateIntent(sampleInput());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.intent.subjectId).toBe('investor-001');
    }
  });

  it('reports the failing path without throwing', () => {
    const input = sampleInput();
    input.intent.horizonYears = 0;
    const result = validateIntent(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((issue) => issue.path)).toContain('intent.horizonYears');
    }
  });

  it('reports a missing capacity basis', () => {
    const input = sampleInput() as unknown as Record<string, Record<string, unknown>>;
    delete (input.intent as Record<string, unknown>).capacityBasis;
    const result = validateIntent(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((issue) => issue.path)).toContain('intent.capacityBasis');
    }
  });
});

describe('verifyPassport', () => {
  it('accepts a fresh passport', () => {
    const result = verifyPassport(freshPassport(), new Date('2026-12-10T00:00:00.000Z'));
    expect(result).toEqual({ valid: true, reason: 'OK' });
  });

  it('rejects a passport edited after issue', () => {
    const passport = freshPassport();
    const tampered: Passport = {
      ...passport,
      constraints: { ...passport.constraints, maxSingleAssetWeight: 0.9 },
    };
    expect(verifyPassport(tampered, ISSUED_AT)).toEqual({
      valid: false,
      reason: 'HASH_MISMATCH',
    });
  });

  it('rejects an expired passport', () => {
    const passport = freshPassport();
    expect(verifyPassport(passport, new Date('2028-01-01T00:00:00.000Z'))).toEqual({
      valid: false,
      reason: 'EXPIRED',
    });
  });

  it('rejects an expired authorization before the passport expires', () => {
    const input = sampleInput();
    input.authorization.expiresAt = '2026-12-20T08:00:00.000Z';
    const passport = createPassport(input, { issuedAt: ISSUED_AT });
    expect(verifyPassport(passport, new Date('2026-12-21T00:00:00.000Z'))).toEqual({
      valid: false,
      reason: 'AUTHORIZATION_EXPIRED',
    });
  });

  it('rejects an unknown version', () => {
    const passport = freshPassport();
    const future = { ...passport, version: 'intent-passport/2' } as unknown as Passport;
    expect(verifyPassport(future, ISSUED_AT).reason).toBe('VERSION_UNSUPPORTED');
  });
});

describe('diffPassports', () => {
  it('reports the changed paths only', () => {
    const left = freshPassport();
    const right: Passport = {
      ...left,
      constraints: { ...left.constraints, maxSingleAssetWeight: 0.3 },
      intent: { ...left.intent, riskTolerance: 3 },
    };
    expect(diffPassports(left, right)).toEqual([
      'constraints.maxSingleAssetWeight',
      'intent.riskTolerance',
    ]);
  });

  it('returns nothing for the same passport', () => {
    const passport = freshPassport();
    expect(diffPassports(passport, passport)).toEqual([]);
  });
});

describe('canonicalize', () => {
  it('sorts keys and keeps array order', () => {
    expect(canonicalize({ b: 1, a: [2, 1] })).toBe('{"a":[2,1],"b":1}');
  });
});

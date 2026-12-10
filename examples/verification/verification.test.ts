import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { passportSchema, verifyPassport } from '@nexus/intent';
import {
  decisionSchema,
  issueReceipt,
  pinPolicy,
  policySchema,
  verifyReceipt,
} from '@nexus/veritas';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const NOW = new Date('2026-12-10T10:00:00.000Z');

function read(name: string): unknown {
  return JSON.parse(readFileSync(join(HERE, name), 'utf8'));
}

const passport = passportSchema.parse(read('passport.json'));
const policy = policySchema.parse(read('policy.json'));
const decision = decisionSchema.parse(read('decision.json'));

describe('the worked example', () => {
  it('holds a passport that matches its own hash and is not expired', () => {
    expect(verifyPassport(passport, NOW)).toEqual({ valid: true, reason: 'OK' });
  });

  it('is inside the authorization the passport grants', () => {
    expect(decision.orderValueEgp).toBeLessThanOrEqual(passport.authorization.maxOrderValueEgp);
    expect(decision.automated).toBe(passport.authorization.allowAutomation);
  });

  it('passes all four verdicts and gives a receipt that verifies', () => {
    const receipt = issueReceipt({
      decision,
      passport,
      policy,
      pin: pinPolicy(policy, NOW),
      now: NOW,
      issuedAt: NOW,
    });

    expect(receipt.verdicts.map((verdict) => verdict.id)).toEqual([
      'INTENT',
      'AUTHORIZATION',
      'SUITABILITY',
      'EVIDENCE',
    ]);
    for (const verdict of receipt.verdicts) {
      expect({ id: verdict.id, status: verdict.status }).toEqual({
        id: verdict.id,
        status: 'PASS',
      });
    }
    expect(receipt.overall).toBe('PASS');
    expect(receipt.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyReceipt(receipt)).toEqual({ valid: true, reason: 'OK' });
  });
});

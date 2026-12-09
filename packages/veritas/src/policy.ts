import { createHash } from 'node:crypto';
import { canonicalize } from './canonical';
import type { Policy } from './schema';

/** A policy hash, kept with the receipt so a later policy edit is visible. */
export type PolicyPin = {
  policyId: string;
  version: string;
  hash: string;
  pinnedAt: string;
};

export type PinReason = 'OK' | 'HASH_MISMATCH' | 'POLICY_ID_MISMATCH' | 'VERSION_MISMATCH';

export type PinResult = { valid: boolean; reason: PinReason };

/** SHA-256 over the canonical form of the policy. */
export function hashPolicy(policy: Policy): string {
  return createHash('sha256').update(canonicalize(policy), 'utf8').digest('hex');
}

export function pinPolicy(policy: Policy, pinnedAt: Date = new Date()): PolicyPin {
  return {
    policyId: policy.policyId,
    version: policy.version,
    hash: hashPolicy(policy),
    pinnedAt: pinnedAt.toISOString(),
  };
}

/**
 * Check a policy against its pin. Any edit to a rule changes the hash, so a
 * policy that was changed after the pin is caught before it is used.
 */
export function verifyPolicyPin(policy: Policy, pin: PolicyPin): PinResult {
  if (policy.policyId !== pin.policyId) {
    return { valid: false, reason: 'POLICY_ID_MISMATCH' };
  }
  if (policy.version !== pin.version) {
    return { valid: false, reason: 'VERSION_MISMATCH' };
  }
  if (hashPolicy(policy) !== pin.hash) {
    return { valid: false, reason: 'HASH_MISMATCH' };
  }
  return { valid: true, reason: 'OK' };
}

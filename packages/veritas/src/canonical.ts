import { createHash } from 'node:crypto';

/**
 * Stable JSON: object keys are sorted, undefined values are dropped, arrays keep
 * their order. Two objects with the same content always give the same string,
 * so the hash does not depend on how the caller built the object.
 *
 * This is a copy of the function in `@nexus/intent`. The packages do not import
 * each other, so the rule is kept here as well. `veritas.test.ts` pins the
 * behaviour.
 */
export function canonicalize(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

/** SHA-256 over the canonical form. Every hash in this package is this call. */
export function hashOf(value: unknown): string {
  return createHash('sha256').update(canonicalize(value), 'utf8').digest('hex');
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortValue);
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return Object.fromEntries(entries.map(([key, entry]) => [key, sortValue(entry)]));
  }
  return value;
}

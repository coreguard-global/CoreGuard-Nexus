import { createHash } from 'node:crypto';
import { canonicalize } from './canonical';
import {
  PASSPORT_VERSION,
  type Passport,
  type PassportBody,
  type PassportInput,
  passportBodySchema,
  passportInputSchema,
} from './schema';

const DAY_MS = 86_400_000;
const DEFAULT_TTL_DAYS = 365;

export type ValidationIssue = { path: string; message: string };

export class IntentValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super(`intent validation failed: ${issues.map((issue) => issue.path).join(', ')}`);
    this.name = 'IntentValidationError';
    this.issues = issues;
  }
}

export type ValidationResult =
  | { ok: true; value: PassportInput }
  | { ok: false; issues: ValidationIssue[] };

export type VerificationReason =
  | 'OK'
  | 'HASH_MISMATCH'
  | 'EXPIRED'
  | 'AUTHORIZATION_EXPIRED'
  | 'VERSION_UNSUPPORTED'
  | 'INVALID_SHAPE';

export type VerificationResult = { valid: boolean; reason: VerificationReason };

function toIssues(error: {
  issues: { path: PropertyKey[]; message: string }[];
}): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.') || '(root)',
    message: issue.message,
  }));
}

/** Check an input without throwing. Use this in a form; use createPassport to issue. */
export function validateIntent(input: unknown): ValidationResult {
  const parsed = passportInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, issues: toIssues(parsed.error) };
  }
  return { ok: true, value: parsed.data };
}

/** SHA-256 over the canonical form of the passport body. */
export function hashBody(body: PassportBody): string {
  return createHash('sha256').update(canonicalize(body), 'utf8').digest('hex');
}

export type CreateOptions = {
  issuedAt?: Date;
  ttlDays?: number;
};

export function createPassport(input: PassportInput, options: CreateOptions = {}): Passport {
  const checked = passportInputSchema.safeParse(input);
  if (!checked.success) {
    throw new IntentValidationError(toIssues(checked.error));
  }

  const issuedAt = options.issuedAt ?? new Date();
  const ttlDays = options.ttlDays ?? DEFAULT_TTL_DAYS;
  const expiresAt = new Date(issuedAt.getTime() + ttlDays * DAY_MS);

  const candidate = {
    version: PASSPORT_VERSION,
    issuedAt: issuedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    intent: checked.data.intent,
    constraints: checked.data.constraints,
    authorization: checked.data.authorization,
  };

  const parsed = passportBodySchema.safeParse(candidate);
  if (!parsed.success) {
    throw new IntentValidationError(toIssues(parsed.error));
  }

  const body = parsed.data;
  return { ...body, hash: hashBody(body) };
}

/**
 * Check a passport without trusting the caller. The hash is recomputed from the
 * body, so any edit after issue is caught. Expiry is checked against `now`.
 *
 * The hash is not a signature. It proves integrity only when the caller holds
 * the original hash from a trusted place. A forger can recompute it, so `OK`
 * means "this body matches this hash", not "the issuer wrote it". An issuer
 * signature comes with VERITAS, not with this package.
 */
export function verifyPassport(passport: Passport, now: Date = new Date()): VerificationResult {
  const { hash, ...body } = passport;

  if (body.version !== PASSPORT_VERSION) {
    return { valid: false, reason: 'VERSION_UNSUPPORTED' };
  }

  const parsed = passportBodySchema.safeParse(body);
  if (!parsed.success) {
    return { valid: false, reason: 'INVALID_SHAPE' };
  }

  if (hashBody(parsed.data) !== hash) {
    return { valid: false, reason: 'HASH_MISMATCH' };
  }

  if (Date.parse(body.expiresAt) <= now.getTime()) {
    return { valid: false, reason: 'EXPIRED' };
  }

  if (Date.parse(body.authorization.expiresAt) <= now.getTime()) {
    return { valid: false, reason: 'AUTHORIZATION_EXPIRED' };
  }

  return { valid: true, reason: 'OK' };
}

/** Paths whose value differs between two passports, for example `constraints.maxSingleAssetWeight`. */
export function diffPassports(left: Passport, right: Passport): string[] {
  const leftLeaves = new Map<string, string>();
  const rightLeaves = new Map<string, string>();
  flatten(left, '', leftLeaves);
  flatten(right, '', rightLeaves);

  const paths = new Set([...leftLeaves.keys(), ...rightLeaves.keys()]);
  return [...paths]
    .filter((path) => path !== 'hash' && leftLeaves.get(path) !== rightLeaves.get(path))
    .sort();
}

function flatten(value: unknown, prefix: string, out: Map<string, string>): void {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      flatten(entry, `${prefix}[${index}]`, out);
    });
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      flatten(entry, prefix ? `${prefix}.${key}` : key, out);
    }
    return;
  }
  out.set(prefix, JSON.stringify(value));
}

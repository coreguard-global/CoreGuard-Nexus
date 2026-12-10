import { z } from 'zod';
import { hashOf } from './canonical';
import { hashPolicy, type PolicyPin, verifyPolicyPin } from './policy';
import {
  type Decision,
  isoDateTime,
  type PassportView,
  type Policy,
  RECEIPT_VERSION,
} from './schema';
import {
  evaluateDecision,
  type Finding,
  overallOf,
  VERDICT_IDS,
  type Verdict,
  verdictOf,
} from './verdicts';

const findingSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  severity: z.enum(['FAIL', 'REVIEW']),
});

const verdictSchema = z.object({
  id: z.enum(VERDICT_IDS),
  status: z.enum(['PASS', 'FAIL', 'REVIEW']),
  findings: z.array(findingSchema),
});

// A receipt with a field it does not define is not the receipt we issued, so
// unknown keys are refused instead of dropped.
const receiptBodySchema = z.strictObject({
  version: z.literal(RECEIPT_VERSION),
  issuedAt: isoDateTime,
  decisionId: z.string().min(1),
  decisionHash: z.string().regex(/^[0-9a-f]{64}$/),
  passportHash: z.string().regex(/^[0-9a-f]{64}$/),
  policyHash: z.string().regex(/^[0-9a-f]{64}$/),
  overall: z.enum(['PASS', 'FAIL', 'REVIEW']),
  verdicts: z.array(verdictSchema).length(VERDICT_IDS.length),
});

export const receiptSchema = receiptBodySchema.extend({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});

export type ReceiptBody = z.infer<typeof receiptBodySchema>;
export type EvidenceReceipt = z.infer<typeof receiptSchema>;

export type IssueInput = {
  decision: Decision;
  passport: PassportView;
  policy: Policy;
  /** When given, the policy is checked against this pin first. */
  pin?: PolicyPin;
  now?: Date;
  issuedAt?: Date;
};

export type ReceiptReason =
  | 'OK'
  | 'HASH_MISMATCH'
  | 'VERSION_UNSUPPORTED'
  | 'INVALID_SHAPE'
  | 'VERDICT_MISMATCH'
  | 'OVERALL_MISMATCH';

export type ReceiptResult = { valid: boolean; reason: ReceiptReason };

/** SHA-256 over the canonical form of the decision. */
export function hashDecision(decision: Decision): string {
  return hashOf(decision);
}

/**
 * Run the verdicts and write a receipt. The receipt pins the passport hash, the
 * policy hash and the decision hash, so a later edit to any of them is visible.
 */
export function issueReceipt(input: IssueInput): EvidenceReceipt {
  const now = input.now ?? new Date();
  const evaluation = evaluateDecision({
    decision: input.decision,
    passport: input.passport,
    policy: input.policy,
    now,
  });

  const pinFindings: Finding[] = [];
  if (input.pin) {
    const check = verifyPolicyPin(input.policy, input.pin);
    if (!check.valid) {
      pinFindings.push({
        code: 'POLICY_PIN_MISMATCH',
        message: `policy does not match its pin: ${check.reason}`,
        severity: 'FAIL',
      });
    }
  }

  const verdicts: Verdict[] = evaluation.verdicts.map((verdict) =>
    verdict.id === 'EVIDENCE' && pinFindings.length > 0
      ? verdictOf('EVIDENCE', [...verdict.findings, ...pinFindings])
      : verdict,
  );

  const body: ReceiptBody = {
    version: RECEIPT_VERSION,
    issuedAt: (input.issuedAt ?? now).toISOString(),
    decisionId: input.decision.decisionId,
    decisionHash: hashDecision(input.decision),
    passportHash: input.passport.hash,
    policyHash: hashPolicy(input.policy),
    overall: overallOf(verdicts),
    verdicts,
  };

  return { ...body, hash: hashOf(body) };
}

/**
 * Check a receipt without trusting the caller. The hash is recomputed from the
 * body, the four verdicts must be the four verdicts, and each status must
 * follow from its own findings, so a receipt cannot claim a PASS over a FAIL.
 *
 * The input is `unknown` on purpose: a receipt arrives as JSON, so the first
 * question is whether it is a receipt at all.
 */
export function verifyReceipt(receipt: unknown): ReceiptResult {
  if (typeof receipt !== 'object' || receipt === null || Array.isArray(receipt)) {
    return { valid: false, reason: 'INVALID_SHAPE' };
  }
  if ((receipt as { version?: unknown }).version !== RECEIPT_VERSION) {
    return { valid: false, reason: 'VERSION_UNSUPPORTED' };
  }

  const parsed = receiptSchema.safeParse(receipt);
  if (!parsed.success) {
    return { valid: false, reason: 'INVALID_SHAPE' };
  }

  const { hash, ...body } = parsed.data;
  if (hashOf(body) !== hash) {
    return { valid: false, reason: 'HASH_MISMATCH' };
  }

  if (body.verdicts.map((verdict) => verdict.id).join() !== VERDICT_IDS.join()) {
    return { valid: false, reason: 'VERDICT_MISMATCH' };
  }

  for (const verdict of body.verdicts) {
    if (verdictOf(verdict.id, verdict.findings).status !== verdict.status) {
      return { valid: false, reason: 'VERDICT_MISMATCH' };
    }
  }

  if (overallOf(body.verdicts) !== body.overall) {
    return { valid: false, reason: 'OVERALL_MISMATCH' };
  }

  return { valid: true, reason: 'OK' };
}

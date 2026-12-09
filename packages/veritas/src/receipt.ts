import { createHash } from 'node:crypto';
import { z } from 'zod';
import { canonicalize } from './canonical';
import { hashPolicy, type PolicyPin, verifyPolicyPin } from './policy';
import { type Decision, type PassportView, type Policy, RECEIPT_VERSION } from './schema';
import {
  type Evaluation,
  evaluateDecision,
  type Finding,
  overallOf,
  type Verdict,
  type VerdictStatus,
} from './verdicts';

const findingSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  severity: z.enum(['FAIL', 'REVIEW']),
});

const verdictSchema = z.object({
  id: z.enum(['INTENT', 'AUTHORIZATION', 'SUITABILITY', 'EVIDENCE']),
  status: z.enum(['PASS', 'FAIL', 'REVIEW']),
  findings: z.array(findingSchema),
});

const receiptBodySchema = z.object({
  version: z.literal(RECEIPT_VERSION),
  issuedAt: z.string(),
  decisionId: z.string().min(1),
  decisionHash: z.string().regex(/^[0-9a-f]{64}$/),
  passportHash: z.string().regex(/^[0-9a-f]{64}$/),
  policyHash: z.string().regex(/^[0-9a-f]{64}$/),
  overall: z.enum(['PASS', 'FAIL', 'REVIEW']),
  verdicts: z.array(verdictSchema).length(4),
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
  | 'OVERALL_MISMATCH';

export type ReceiptResult = { valid: boolean; reason: ReceiptReason };

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** SHA-256 over the canonical form of the decision. */
export function hashDecision(decision: Decision): string {
  return sha256(canonicalize(decision));
}

function hashReceiptBody(body: ReceiptBody): string {
  return sha256(canonicalize(body));
}

/**
 * Run the verdicts and write a receipt. The receipt pins the passport hash, the
 * policy hash and the decision hash, so a later edit to any of them is visible.
 */
export function issueReceipt(input: IssueInput): EvidenceReceipt {
  const now = input.now ?? new Date();
  const evaluation: Evaluation = evaluateDecision({
    decision: input.decision,
    passport: input.passport,
    policy: input.policy,
    now,
  });

  const verdicts: Verdict[] = evaluation.verdicts.map((verdict) => ({
    ...verdict,
    findings: [...verdict.findings],
  }));

  if (input.pin) {
    const check = verifyPolicyPin(input.policy, input.pin);
    if (!check.valid) {
      const finding: Finding = {
        code: 'POLICY_PIN_MISMATCH',
        message: `policy does not match its pin: ${check.reason}`,
        severity: 'FAIL',
      };
      const evidence = verdicts.find((verdict) => verdict.id === 'EVIDENCE');
      if (evidence) {
        evidence.findings.push(finding);
        evidence.status = 'FAIL';
      }
    }
  }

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

  return { ...body, hash: hashReceiptBody(body) };
}

/**
 * Check a receipt without trusting the caller. The hash is recomputed from the
 * body, and the overall status must agree with the four verdicts.
 */
export function verifyReceipt(receipt: EvidenceReceipt): ReceiptResult {
  if (receipt.version !== RECEIPT_VERSION) {
    return { valid: false, reason: 'VERSION_UNSUPPORTED' };
  }

  const { hash, ...body } = receipt;
  const parsed = receiptBodySchema.safeParse(body);
  if (!parsed.success) {
    return { valid: false, reason: 'INVALID_SHAPE' };
  }

  if (hashReceiptBody(parsed.data) !== hash) {
    return { valid: false, reason: 'HASH_MISMATCH' };
  }

  if (overallOf(parsed.data.verdicts) !== parsed.data.overall) {
    return { valid: false, reason: 'OVERALL_MISMATCH' };
  }

  return { valid: true, reason: 'OK' };
}

/** The verdict status a receipt reports, for a screen or a log line. */
export function receiptStatus(receipt: EvidenceReceipt): VerdictStatus {
  return receipt.overall;
}

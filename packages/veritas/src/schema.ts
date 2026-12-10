import { z } from 'zod';

/** Bump this when the shape or the meaning of a receipt field changes. */
export const RECEIPT_VERSION = 'veritas-receipt/1';
/** Bump this when a policy rule changes meaning. */
export const POLICY_VERSION = 'veritas-policy/1';

const sha256 = z.string().regex(/^[0-9a-f]{64}$/, 'expected a SHA-256 hex digest');

/** A date-time string that `Date.parse` understands. */
export const isoDateTime = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'expected an ISO date-time');

export const assetClassSchema = z.enum(['equity', 'sukuk', 'gold', 'cash']);
export const actionSchema = z.enum(['hold', 'rebalance', 'buy', 'sell']);
export const scopeSchema = z.enum(['advisory_only', 'rebalance_within_limits', 'full_discretion']);

/**
 * The verifier's own limits. They are independent of the investor's passport,
 * so the stricter of the two applies. A policy is pinned by hash before use.
 */
export const policySchema = z.object({
  version: z.literal(POLICY_VERSION),
  policyId: z.string().min(1),
  effectiveFrom: isoDateTime,
  rules: z.object({
    maxSingleAssetWeight: z.number().min(0).max(1),
    maxSectorWeight: z.number().min(0).max(1),
    maxDrawdownTolerance: z.number().min(0).max(1),
    maxOrderValueEgp: z.number().positive(),
    /** Evidence keys the decision must carry, for example `marketData`. */
    requiredEvidence: z.array(z.string().min(1)).min(1),
  }),
});

/**
 * The parts of a passport that verification reads. It is a plain shape, not an
 * import, so VERITAS can check a passport it did not issue.
 */
export const passportViewSchema = z.object({
  version: z.string().min(1),
  hash: sha256,
  expiresAt: isoDateTime,
  intent: z.object({
    horizonYears: z.number().min(0),
    maxDrawdownTolerance: z.number().min(0).max(1),
  }),
  constraints: z.object({
    maxSingleAssetWeight: z.number().min(0).max(1),
    maxSectorWeight: z.number().min(0).max(1),
    allowedAssetClasses: z.array(assetClassSchema).min(1),
    excludedSymbols: z.array(z.string().min(1)),
    rebalanceBandPct: z.number().min(0).max(0.5),
  }),
  authorization: z.object({
    scope: scopeSchema,
    expiresAt: isoDateTime,
    allowAutomation: z.boolean(),
    maxOrderValueEgp: z.number().positive(),
  }),
});

/** The passport view without its hash, which is the part an issuer signs. */
export const passportBodySchema = passportViewSchema.omit({ hash: true });

export const holdingSchema = z.object({
  symbol: z.string().min(1),
  assetClass: assetClassSchema,
  sector: z.string().min(1),
  weight: z.number().min(0).max(1),
});

/**
 * A decision the robo-advisor proposes. VERITAS does not make it and does not
 * change it. It only reads it and compares it to the passport and the policy.
 */
export const decisionSchema = z.object({
  decisionId: z.string().min(1),
  decidedAt: isoDateTime,
  action: actionSchema,
  automated: z.boolean(),
  orderValueEgp: z.number().min(0),
  holdings: z.array(holdingSchema).min(1).max(50),
  /** The loss the advisor says this portfolio can take. */
  estimatedMaxDrawdown: z.number().min(0).max(1),
  rationale: z.string().min(1),
  /** Named inputs, for example `{ marketData: 'egx30-2026-12-08' }`. */
  evidence: z.record(z.string(), z.string()),
});

export type AssetClass = z.infer<typeof assetClassSchema>;
export type Action = z.infer<typeof actionSchema>;
export type Scope = z.infer<typeof scopeSchema>;
export type Policy = z.infer<typeof policySchema>;
export type PassportView = z.infer<typeof passportViewSchema>;
export type PassportBody = z.infer<typeof passportBodySchema>;
export type Holding = z.infer<typeof holdingSchema>;
export type Decision = z.infer<typeof decisionSchema>;

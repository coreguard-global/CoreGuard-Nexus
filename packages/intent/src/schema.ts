import { z } from 'zod';

/** Bump this when the shape or the meaning of a field changes. */
export const PASSPORT_VERSION = 'intent-passport/2';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');

const isoDateTime = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'expected an ISO date-time');

export const goalSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  targetAmountEgp: z.number().positive(),
  targetDate: isoDate,
  priority: z.enum(['essential', 'important', 'aspirational']),
});

/**
 * What the investor can actually survive, as opposed to what they say they want.
 * `maxDrawdownTolerance` is the loss the investor can take without changing the
 * plan. The basis fields say why that number is credible.
 */
export const capacityBasisSchema = z.object({
  incomeStability: z.enum(['stable', 'variable', 'uncertain']),
  emergencyFundMonths: z.number().int().min(0).max(36),
});

export const intentSchema = z.object({
  subjectId: z.string().min(1),
  currency: z.literal('EGP'),
  horizonYears: z.number().min(0.5).max(40),
  goals: z.array(goalSchema).min(1).max(8),
  /** What the investor says they want. 1 is lowest, 5 is highest. */
  riskTolerance: z.number().int().min(1).max(5),
  /** What the investor can actually survive, as a share of the portfolio. */
  maxDrawdownTolerance: z.number().min(0).max(1),
  capacityBasis: capacityBasisSchema,
  liquidity: z.object({
    reserveAmountEgp: z.number().min(0),
    reserveMonths: z.number().int().min(0).max(36),
  }),
  experience: z.enum(['none', 'basic', 'experienced']),
});

export const constraintsSchema = z.object({
  maxSingleAssetWeight: z.number().min(0).max(1),
  maxSectorWeight: z.number().min(0).max(1),
  allowedAssetClasses: z.array(z.enum(['equity', 'sukuk', 'gold', 'cash'])).min(1),
  excludedSymbols: z.array(z.string().min(1)).max(50),
  /** How far a weight may drift before a rebalance is required. */
  rebalanceBandPct: z.number().min(0).max(0.5),
});

export const authorizationSchema = z.object({
  scope: z.enum(['advisory_only', 'rebalance_within_limits', 'full_discretion']),
  grantedAt: isoDateTime,
  expiresAt: isoDateTime,
  allowAutomation: z.boolean(),
  maxOrderValueEgp: z.number().positive(),
});

export const passportInputSchema = z.object({
  intent: intentSchema,
  constraints: constraintsSchema,
  authorization: authorizationSchema,
});

export const passportBodySchema = z.object({
  version: z.literal(PASSPORT_VERSION),
  issuedAt: isoDateTime,
  expiresAt: isoDateTime,
  intent: intentSchema,
  constraints: constraintsSchema,
  authorization: authorizationSchema,
});

export const passportSchema = passportBodySchema.extend({
  hash: z.string().regex(/^[0-9a-f]{64}$/, 'expected a SHA-256 hex digest'),
});

export type Goal = z.infer<typeof goalSchema>;
export type CapacityBasis = z.infer<typeof capacityBasisSchema>;
export type Intent = z.infer<typeof intentSchema>;
export type Constraints = z.infer<typeof constraintsSchema>;
export type Authorization = z.infer<typeof authorizationSchema>;
export type PassportBody = z.infer<typeof passportBodySchema>;
export type Passport = z.infer<typeof passportSchema>;
export type PassportInput = z.infer<typeof passportInputSchema>;

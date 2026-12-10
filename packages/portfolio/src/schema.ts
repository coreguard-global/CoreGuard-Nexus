import { z } from 'zod';

/** Bump this when the engine changes how it builds weights. */
export const ENGINE_VERSION = 'portfolio-engine/0.1.0';

const assetClassSchema = z.enum(['equity', 'sukuk', 'gold', 'cash']);

/**
 * The parts of an intent the engine reads. It is a plain shape, so the caller
 * passes what the investor agreed to and the engine imports no other package.
 */
export const portfolioIntentSchema = z.object({
  currency: z.literal('EGP'),
  horizonYears: z.number().min(0.5).max(40),
  maxDrawdownTolerance: z.number().min(0).max(1),
  constraints: z.object({
    maxSingleAssetWeight: z.number().min(0).max(1),
    maxSectorWeight: z.number().min(0).max(1),
    allowedAssetClasses: z.array(assetClassSchema).min(1),
    excludedSymbols: z.array(z.string().min(1)),
    rebalanceBandPct: z.number().min(0).max(0.5),
  }),
});

export const holdingSchema = z.object({
  symbol: z.string().min(1),
  assetClass: assetClassSchema,
  sector: z.string().min(1),
  weight: z.number().min(0).max(1),
});

/**
 * The loss the EGX 30 took at its worst, with the source of that number. The
 * engine does not invent it: the caller passes the measured value and names it.
 */
export const equityDrawdownSchema = z.object({
  atFullEquity: z.number().gt(0).max(1),
  source: z.string().min(1),
});

export const allocateInputSchema = z.object({
  intent: portfolioIntentSchema,
  portfolioValueEgp: z.number().positive(),
  equityDrawdown: equityDrawdownSchema,
  current: z.array(holdingSchema).optional(),
  decisionId: z.string().min(1).optional(),
  decidedAt: z.string().optional(),
  automated: z.boolean().optional(),
});

/**
 * The decision the engine proposes. It is the same shape VERITAS reads, but
 * this package does not import VERITAS: the contract is the field set, and an
 * integration test proves the two stay in step.
 */
export const proposedDecisionSchema = z.object({
  decisionId: z.string().min(1),
  decidedAt: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
  action: z.enum(['hold', 'rebalance', 'buy', 'sell']),
  automated: z.boolean(),
  orderValueEgp: z.number().min(0),
  holdings: z.array(holdingSchema).min(1).max(50),
  estimatedMaxDrawdown: z.number().min(0).max(1),
  rationale: z.string().min(1),
  evidence: z.record(z.string(), z.string()),
});

export type PortfolioIntent = z.infer<typeof portfolioIntentSchema>;
export type Holding = z.infer<typeof holdingSchema>;
export type EquityDrawdown = z.infer<typeof equityDrawdownSchema>;
export type AllocateInput = z.infer<typeof allocateInputSchema>;
export type ProposedDecision = z.infer<typeof proposedDecisionSchema>;

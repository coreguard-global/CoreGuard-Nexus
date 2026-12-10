import { z } from 'zod';

/** Bump this when the shape or the meaning of an explanation changes. */
export const EXPLAIN_VERSION = 'explain/1';

const holdingSchema = z.object({
  symbol: z.string().min(1),
  assetClass: z.enum(['equity', 'sukuk', 'gold', 'cash']),
  sector: z.string().min(1),
  weight: z.number().min(0).max(1),
});

/**
 * The parts of a decision an explanation reads. It is a plain shape, so this
 * package does not import the portfolio engine or the verifier.
 */
export const decisionSchema = z.object({
  decisionId: z.string().min(1),
  action: z.enum(['hold', 'rebalance', 'buy', 'sell']),
  orderValueEgp: z.number().min(0),
  holdings: z.array(holdingSchema).min(1).max(50),
  estimatedMaxDrawdown: z.number().min(0).max(1),
});

/** The parts of the investor's intent an explanation reads. */
export const intentSchema = z.object({
  horizonYears: z.number().min(0),
  maxDrawdownTolerance: z.number().min(0).max(1),
  constraints: z.object({
    maxSingleAssetWeight: z.number().min(0).max(1),
    maxSectorWeight: z.number().min(0).max(1),
    allowedAssetClasses: z.array(z.enum(['equity', 'sukuk', 'gold', 'cash'])).min(1),
    excludedSymbols: z.array(z.string().min(1)),
    rebalanceBandPct: z.number().min(0).max(0.5),
  }),
});

/**
 * The measured fall of the equity market, with the name of the file it came
 * from. The explanation repeats this number; it never makes one up.
 */
export const equityDrawdownSchema = z.object({
  atFullEquity: z.number().gt(0).max(1),
  source: z.string().min(1),
});

export const explainInputSchema = z.object({
  decision: decisionSchema,
  intent: intentSchema,
  equityDrawdown: equityDrawdownSchema,
  portfolioValueEgp: z.number().positive(),
});

/** A reason code, so a screen or a test can look for one cause by name. */
export const reasonCodes = [
  'NO_EQUITY_ALLOWED',
  'ALL_EQUITY_TOLERANCE_ABOVE_DRAWDOWN',
  'EQUITY_SHARE_FROM_TOLERANCE',
  'CASH_RESIDUAL_FROM_TOLERANCE',
  'CASH_RESIDUAL_FROM_CAPS',
  'EQUAL_WEIGHTS',
  'SINGLE_CAP_APPLIED',
  'SECTOR_CAP_APPLIED',
  'EXCLUDED_SYMBOLS_SKIPPED',
  'DRAWDOWN_UNDER_TOLERANCE',
  'DRAWDOWN_OVER_TOLERANCE',
  'NO_TRADE',
  'TRADE_AMOUNT',
] as const;

export type ReasonCode = (typeof reasonCodes)[number];
export type Decision = z.infer<typeof decisionSchema>;
export type Intent = z.infer<typeof intentSchema>;
export type EquityDrawdown = z.infer<typeof equityDrawdownSchema>;
export type ExplainInput = z.infer<typeof explainInputSchema>;

export type Section = {
  id: 'equity' | 'weights' | 'limits' | 'drawdown' | 'trade';
  title: string;
  sentences: string[];
};

export type Explanation = {
  version: typeof EXPLAIN_VERSION;
  locale: 'ar';
  /** One sentence that a screen can show on its own. */
  headline: string;
  sections: Section[];
  reasons: { code: ReasonCode; sentence: string }[];
  /** Every number the text uses, so a reader can check it against the input. */
  numbers: Record<string, number>;
};

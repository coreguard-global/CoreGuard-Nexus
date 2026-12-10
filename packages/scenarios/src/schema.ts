import { z } from 'zod';

/** Bump this when the shape or the meaning of a scenario result changes. */
export const SCENARIOS_VERSION = 'scenarios/1';

const holdingSchema = z.object({
  symbol: z.string().min(1),
  assetClass: z.enum(['equity', 'sukuk', 'gold', 'cash']),
  sector: z.string().min(1),
  weight: z.number().min(0).max(1),
});

/**
 * One test to run against the current portfolio. `deeper_fall` keeps the
 * investor's limit and drops the market harder. `tighter_limit` keeps the
 * measured fall and lowers the limit.
 */
export const scenarioSchema = z.discriminatedUnion('kind', [
  z.object({
    id: z.string().min(1),
    kind: z.literal('deeper_fall'),
    /** The EGX 30 fall to test, as a share of the portfolio at full equity. */
    drawdownAtFullEquity: z.number().gt(0).max(1),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('tighter_limit'),
    /** The loss the investor says they can take, under this test. */
    maxDrawdownTolerance: z.number().min(0).max(1),
  }),
]);

/**
 * What a test needs: the portfolio as it stands, its value, the investor's
 * current limit and the measured fall the limit was set against. It is a plain
 * shape, so this package does not import the engine or the verifier.
 */
export const scenarioInputSchema = z
  .object({
    decision: z.object({
      decisionId: z.string().min(1),
      holdings: z.array(holdingSchema).min(1).max(50),
    }),
    portfolioValueEgp: z.number().positive(),
    baseDrawdown: z.object({
      atFullEquity: z.number().gt(0).max(1),
      source: z.string().min(1),
    }),
    baseMaxDrawdownTolerance: z.number().min(0).max(1),
    scenarios: z.array(scenarioSchema).min(1).max(20),
  })
  .refine(
    (input) =>
      new Set(input.scenarios.map((scenario) => scenario.id)).size === input.scenarios.length,
    { message: 'scenario ids must be unique', path: ['scenarios'] },
  );

export type Scenario = z.infer<typeof scenarioSchema>;
export type ScenarioInput = z.infer<typeof scenarioInputSchema>;

export type ScenarioResult = {
  id: string;
  kind: Scenario['kind'];
  /** The equity share of the portfolio the test was run on. */
  equityWeight: number;
  /** The market fall the test used, at full equity. */
  drawdownAtFullEquity: number;
  /** The investor's limit the test used. */
  maxDrawdownTolerance: number;
  /** The portfolio loss under the test: equity share times the fall. */
  portfolioLossPct: number;
  /** The same loss in Egyptian pounds. */
  portfolioLossEgp: number;
  /** Limit minus loss. Negative means the portfolio is over the limit. */
  headroomPct: number;
  withinLimit: boolean;
  /**
   * The equity share that would sit exactly on the limit under this fall, from
   * 0 to 1. It ignores the single-asset and sector caps, which can only make
   * the reachable share lower.
   */
  equityShareForLimit: number;
  /** True when the current equity share is above the one the limit allows. */
  needsLowerEquity: boolean;
};

export type ScenarioReport = {
  version: typeof SCENARIOS_VERSION;
  decisionId: string;
  /** The equity share of the portfolio that every test starts from. */
  equityWeight: number;
  /** The cash share. The rest of the portfolio, as the engine leaves it. */
  cashWeight: number;
  /** How many tests the portfolio fails at its current weights. */
  failing: number;
  results: ScenarioResult[];
};

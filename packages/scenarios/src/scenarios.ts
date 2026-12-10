import {
  SCENARIOS_VERSION,
  type Scenario,
  type ScenarioInput,
  type ScenarioReport,
  type ScenarioResult,
  scenarioInputSchema,
} from './schema';

/**
 * What-if stress tests on a portfolio that already exists.
 *
 * This package reads weights and does arithmetic. It does not choose weights,
 * and it does not verify a decision. Each test answers one question with one
 * number: if the market falls this much, or if the limit is this tight, does the
 * portfolio stay inside the limit, and by how much does it miss.
 */

const EPS = 1e-9;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** The fall and the limit a test uses. */
function measuresOf(
  scenario: Scenario,
  input: ScenarioInput,
): { drawdown: number; tolerance: number } {
  if (scenario.kind === 'deeper_fall') {
    return { drawdown: scenario.drawdownAtFullEquity, tolerance: input.baseMaxDrawdownTolerance };
  }
  return { drawdown: input.baseDrawdown.atFullEquity, tolerance: scenario.maxDrawdownTolerance };
}

export function runScenarios(rawInput: ScenarioInput): ScenarioReport {
  const input = scenarioInputSchema.parse(rawInput);

  const equityWeight = input.decision.holdings
    .filter((holding) => holding.assetClass === 'equity')
    .reduce((sum, holding) => sum + holding.weight, 0);
  const cashWeight = input.decision.holdings
    .filter((holding) => holding.assetClass === 'cash')
    .reduce((sum, holding) => sum + holding.weight, 0);

  const results: ScenarioResult[] = input.scenarios.map((scenario) => {
    const { drawdown, tolerance } = measuresOf(scenario, input);

    // The equity share takes the fall; cash does not. Nothing else in the
    // portfolio is assumed to move, because no other asset is modelled here.
    const portfolioLossPct = equityWeight * drawdown;
    const headroomPct = tolerance - portfolioLossPct;
    const equityShareForLimit = clamp(tolerance / drawdown, 0, 1);

    return {
      id: scenario.id,
      kind: scenario.kind,
      equityWeight,
      drawdownAtFullEquity: drawdown,
      maxDrawdownTolerance: tolerance,
      portfolioLossPct,
      portfolioLossEgp: Math.round(portfolioLossPct * input.portfolioValueEgp),
      headroomPct,
      withinLimit: portfolioLossPct <= tolerance + EPS,
      equityShareForLimit,
      needsLowerEquity: equityWeight > equityShareForLimit + EPS,
    };
  });

  return {
    version: SCENARIOS_VERSION,
    decisionId: input.decision.decisionId,
    equityWeight,
    cashWeight,
    failing: results.filter((result) => !result.withinLimit).length,
    results,
  };
}

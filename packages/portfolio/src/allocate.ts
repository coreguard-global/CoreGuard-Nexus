import type { AllocateInput, Holding, ProposedDecision } from './schema';
import { allocateInputSchema, ENGINE_VERSION, proposedDecisionSchema } from './schema';
import { EGX_UNIVERSE, UNIVERSE_VERSION, type UniverseEntry } from './universe';

const WEIGHT_STEP = 10_000;

const CASH: Holding = { symbol: 'CASH', assetClass: 'cash', sector: 'cash', weight: 1 };

function round(value: number): number {
  return Math.round(value * WEIGHT_STEP) / WEIGHT_STEP;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/**
 * Start from the investor's drawdown tolerance. The equity share is the part of
 * the portfolio that can take that loss when the EGX 30 is at its worst.
 */
function equityShareOf(tolerance: number, drawdownAtFullEquity: number): number {
  return clamp(tolerance / drawdownAtFullEquity, 0, 1);
}

/** Scale one sector down to its cap and return the weight that left the sector. */
function applySectorCaps(
  weights: Map<string, number>,
  entries: Map<string, UniverseEntry>,
  sectorCap: number,
): number {
  const bySector = new Map<string, string[]>();
  for (const symbol of weights.keys()) {
    const entry = entries.get(symbol);
    if (!entry) continue;
    const list = bySector.get(entry.sector) ?? [];
    list.push(symbol);
    bySector.set(entry.sector, list);
  }

  let released = 0;
  for (const symbols of bySector.values()) {
    const total = symbols.reduce((sum, symbol) => sum + (weights.get(symbol) ?? 0), 0);
    if (total <= sectorCap) continue;
    const factor = sectorCap / total;
    for (const symbol of symbols) {
      const before = weights.get(symbol) ?? 0;
      weights.set(symbol, before * factor);
      released += before - before * factor;
    }
  }
  return released;
}

function drift(target: Holding[], current: Holding[]): number {
  const symbols = new Set([...target, ...current].map((holding) => holding.symbol));
  let worst = 0;
  for (const symbol of symbols) {
    const left = target.find((holding) => holding.symbol === symbol)?.weight ?? 0;
    const right = current.find((holding) => holding.symbol === symbol)?.weight ?? 0;
    worst = Math.max(worst, Math.abs(left - right));
  }
  return worst;
}

/**
 * The share of the portfolio that changes hands. A build from cash is the whole
 * portfolio; otherwise it is half the sum of the moves, so a buy is not counted
 * twice with its matching sell.
 */
function turnoverShare(target: Holding[], current: Holding[]): number {
  if (current.length === 0) {
    return target.reduce((sum, holding) => sum + holding.weight, 0);
  }
  const symbols = new Set([...target, ...current].map((holding) => holding.symbol));
  let moved = 0;
  for (const symbol of symbols) {
    const left = target.find((holding) => holding.symbol === symbol)?.weight ?? 0;
    const right = current.find((holding) => holding.symbol === symbol)?.weight ?? 0;
    moved += Math.abs(left - right);
  }
  return moved / 2;
}

/**
 * Build target weights and return a decision in the shape VERITAS reads.
 *
 * The engine reads only the investor's intent, a portfolio value and a measured
 * equity drawdown. It applies the passport caps, keeps the rest in cash, and
 * reports the turnover. It holds no verification rules.
 */
export function allocate(rawInput: AllocateInput): ProposedDecision {
  const input = allocateInputSchema.parse(rawInput);
  const { intent, equityDrawdown } = input;
  const entries = new Map(EGX_UNIVERSE.map((entry) => [entry.symbol, entry]));
  const excluded = new Set(intent.constraints.excludedSymbols);
  const allowsEquity = intent.constraints.allowedAssetClasses.includes('equity');

  const candidates = EGX_UNIVERSE.filter(
    (entry) => allowsEquity && !excluded.has(entry.symbol),
  ).slice(0, 20);

  const weights = new Map<string, number>();
  const equityTarget =
    candidates.length === 0
      ? 0
      : equityShareOf(intent.maxDrawdownTolerance, equityDrawdown.atFullEquity);

  if (candidates.length > 0) {
    const each = equityTarget / candidates.length;
    for (const entry of candidates) {
      weights.set(entry.symbol, Math.min(each, intent.constraints.maxSingleAssetWeight));
    }
    applySectorCaps(weights, entries, intent.constraints.maxSectorWeight);
  }

  const equityTotal = [...weights.values()].reduce((sum, weight) => sum + weight, 0);
  for (const [symbol, weight] of weights) {
    weights.set(symbol, round(weight));
  }
  const roundedEquity = [...weights.values()].reduce((sum, weight) => sum + weight, 0);
  const cash = round(clamp(1 - roundedEquity, 0, 1));

  const holdings: Holding[] = [];
  for (const [symbol, weight] of weights) {
    const entry = entries.get(symbol);
    if (!entry || weight <= 0) continue;
    holdings.push({
      symbol: entry.symbol,
      assetClass: entry.assetClass,
      sector: entry.sector,
      weight,
    });
  }
  if (cash > 0) {
    holdings.push({ ...CASH, weight: cash });
  }

  const current = input.current ?? [];
  const needsRebalance =
    current.length === 0 || drift(holdings, current) > intent.constraints.rebalanceBandPct;
  const target = needsRebalance ? holdings : current;
  const moved = needsRebalance ? turnoverShare(holdings, current) : 0;
  const estimatedMaxDrawdown = round(equityTotal * equityDrawdown.atFullEquity);

  const equityPct = Math.round(equityTotal * 1000) / 10;
  const tolerancePct = Math.round(intent.maxDrawdownTolerance * 1000) / 10;
  const drawdownPct = Math.round(equityDrawdown.atFullEquity * 1000) / 10;

  const rationale = needsRebalance
    ? `Hold ${equityPct}% in EGX equities and ${Math.round(cash * 1000) / 10}% in cash. ` +
      `The investor can take a ${tolerancePct}% loss, and the EGX 30 fell ${drawdownPct}% at its worst. ` +
      `Turnover is ${Math.round(moved * 1000) / 10}% of the portfolio.`
    : `Hold the current weights. The largest move is inside the ${intent.constraints.rebalanceBandPct * 100}% band.`;

  const decision: ProposedDecision = {
    decisionId: input.decisionId ?? `decision-${input.decidedAt ?? new Date().toISOString()}`,
    decidedAt: input.decidedAt ?? new Date().toISOString(),
    action: needsRebalance ? 'rebalance' : 'hold',
    automated: input.automated ?? true,
    orderValueEgp: Math.round(moved * input.portfolioValueEgp),
    holdings: target,
    estimatedMaxDrawdown,
    rationale,
    evidence: {
      marketData: equityDrawdown.source,
      modelVersion: ENGINE_VERSION,
      universe: UNIVERSE_VERSION,
      portfolioValueEgp: String(input.portfolioValueEgp),
    },
  };

  return proposedDecisionSchema.parse(decision);
}

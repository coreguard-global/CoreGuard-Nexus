import { explainDecision } from '@nexus/explain';
import { createPassport } from '@nexus/intent';
import { allocate } from '@nexus/portfolio';
import { runScenarios } from '@nexus/scenarios';
import {
  type Evaluation,
  type EvidenceReceipt,
  evaluateDecision,
  issueReceipt,
  type PassportView,
  type Policy,
  type PolicyPin,
  pinPolicy,
  verifyReceipt,
} from '@nexus/veritas';
import { readMarketFall } from './market';

/**
 * One demo investor, one decision, one receipt. Every number on the screens
 * comes from this file and from the engines it calls. The clock is fixed, so
 * the same build prints the same values, and the hashes are stable.
 *
 * The screens import the workspace engines by name. They are not declared in
 * `apps/web/package.json`, because the committed lockfile is shared with every
 * package and the root workspace already links them into `node_modules`. The
 * lockfile stays as it is, and `npm ci` keeps working.
 */

export const DEMO_NOW = new Date('2026-12-10T10:00:00.000Z');
export const PORTFOLIO_VALUE_EGP = 90_000;

export const policy: Policy = {
  version: 'veritas-policy/1',
  policyId: 'nexus-baseline',
  effectiveFrom: '2026-12-01T00:00:00.000Z',
  rules: {
    maxSingleAssetWeight: 0.3,
    maxSectorWeight: 0.45,
    maxDrawdownTolerance: 0.2,
    maxOrderValueEgp: 150_000,
    requiredEvidence: ['marketData'],
  },
};

export type Demo = {
  now: Date;
  portfolioValueEgp: number;
  market: ReturnType<typeof readMarketFall>;
  passport: ReturnType<typeof createPassport>;
  view: PassportView;
  ledger: { maxDrawdownTolerance: number; horizonYears: number };
  decision: ReturnType<typeof allocate>;
  policy: Policy;
  pin: PolicyPin;
  evaluation: Evaluation;
  receipt: EvidenceReceipt;
  receiptCheck: ReturnType<typeof verifyReceipt>;
  explanation: ReturnType<typeof explainDecision>;
  scenarios: ReturnType<typeof runScenarios>;
  tampered: Evaluation;
};

export function buildDemo(): Demo {
  const market = readMarketFall();

  const passport = createPassport(
    {
      intent: {
        subjectId: 'investor-001',
        currency: 'EGP',
        horizonYears: 3,
        goals: [
          {
            id: 'goal-education',
            label: 'صندوق تعليم',
            targetAmountEgp: 250_000,
            targetDate: '2029-09-01',
            priority: 'essential',
          },
        ],
        riskTolerance: 2,
        maxDrawdownTolerance: 0.12,
        capacityBasis: { incomeStability: 'stable', emergencyFundMonths: 6 },
        liquidity: { reserveAmountEgp: 50_000, reserveMonths: 6 },
        experience: 'basic',
      },
      constraints: {
        maxSingleAssetWeight: 0.25,
        maxSectorWeight: 0.4,
        allowedAssetClasses: ['equity', 'cash'],
        excludedSymbols: ['TABL'],
        rebalanceBandPct: 0.05,
      },
      authorization: {
        scope: 'rebalance_within_limits',
        grantedAt: '2026-12-10T09:00:00.000Z',
        expiresAt: '2027-12-10T09:00:00.000Z',
        allowAutomation: true,
        maxOrderValueEgp: 100_000,
      },
    },
    { issuedAt: new Date('2026-12-10T09:00:00.000Z'), ttlDays: 365 },
  );

  const view = passport as PassportView;
  const equityDrawdown = { atFullEquity: market.atFullEquity, source: market.source };

  const decision = allocate({
    intent: {
      currency: passport.intent.currency,
      horizonYears: passport.intent.horizonYears,
      maxDrawdownTolerance: passport.intent.maxDrawdownTolerance,
      constraints: passport.constraints,
    },
    portfolioValueEgp: PORTFOLIO_VALUE_EGP,
    equityDrawdown,
    decisionId: 'decision-demo-001',
    decidedAt: DEMO_NOW.toISOString(),
    automated: true,
  });

  const pin = pinPolicy(policy, DEMO_NOW);
  const evaluation = evaluateDecision({ decision, passport: view, policy, now: DEMO_NOW });
  const receipt = issueReceipt({
    decision,
    passport: view,
    policy,
    pin,
    now: DEMO_NOW,
    issuedAt: DEMO_NOW,
  });

  const explanation = explainDecision({
    decision,
    intent: {
      horizonYears: passport.intent.horizonYears,
      maxDrawdownTolerance: passport.intent.maxDrawdownTolerance,
      constraints: passport.constraints,
    },
    equityDrawdown,
    portfolioValueEgp: PORTFOLIO_VALUE_EGP,
  });

  const scenarios = runScenarios({
    decision: { decisionId: decision.decisionId, holdings: decision.holdings },
    portfolioValueEgp: PORTFOLIO_VALUE_EGP,
    baseDrawdown: equityDrawdown,
    baseMaxDrawdownTolerance: passport.intent.maxDrawdownTolerance,
    scenarios: [
      { id: 'fall-12', kind: 'deeper_fall', drawdownAtFullEquity: 0.12 },
      { id: 'fall-25', kind: 'deeper_fall', drawdownAtFullEquity: 0.25 },
      { id: 'fall-40', kind: 'deeper_fall', drawdownAtFullEquity: 0.4 },
      { id: 'limit-8', kind: 'tighter_limit', maxDrawdownTolerance: 0.08 },
      { id: 'limit-4', kind: 'tighter_limit', maxDrawdownTolerance: 0.04 },
    ],
  });

  const tamperedDecision = {
    ...decision,
    holdings: decision.holdings.map((holding) =>
      holding.symbol === 'COMI' ? { ...holding, weight: 0.9 } : holding,
    ),
  };
  const tampered = evaluateDecision({
    decision: tamperedDecision,
    passport: view,
    policy,
    now: DEMO_NOW,
  });

  return {
    now: DEMO_NOW,
    portfolioValueEgp: PORTFOLIO_VALUE_EGP,
    market,
    passport,
    view,
    ledger: {
      maxDrawdownTolerance: passport.intent.maxDrawdownTolerance,
      horizonYears: passport.intent.horizonYears,
    },
    decision,
    policy,
    pin,
    evaluation,
    receipt,
    receiptCheck: verifyReceipt(receipt),
    explanation,
    scenarios,
    tampered,
  };
}

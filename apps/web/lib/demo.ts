import { createPrivateKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
  type PublicKeyEntry,
  pinPolicy,
  type Signed,
  type SignedPassport,
  type SignedPassportResult,
  type SignedReceiptResult,
  sign,
  signPassport,
  verifyReceipt,
  verifySignedPassport,
  verifySignedReceipt,
} from '@nexus/veritas';
import { readBacktest } from './backtest';
import { readKeyList } from './keys';
import { readMarketFall } from './market';

/**
 * One demo investor, one decision, one receipt. Every number on the screens
 * comes from this file and from the engines it calls. The clock is fixed, so
 * the same build prints the same values, and the hashes are stable.
 */

export const DEMO_NOW = new Date('2026-12-10T10:00:00.000Z');
export const PORTFOLIO_VALUE_EGP = 90_000;

/**
 * Every number on the screens is labeled with its source: the anchors are
 * real closes, the daily series is synthetic. See docs/DATA.md.
 */
export const sourceLabel =
  '36 إغلاقًا حقيقيًا (egx30-anchors.csv) + 250 جلسة اصطناعية (egx30-synthetic-daily.csv)';

/**
 * One shared set of limits for the demo. The investor passport and the
 * verifier policy read the same constants, so every screen, verdict and
 * receipt shows the same numbers. (In production the policy is set by the
 * verifying organisation and pinned by hash; here the demo pins the same
 * baseline it issues the passport with, so the screens cannot disagree.)
 */
export const DEMO_LIMITS = {
  maxSingleAssetWeight: 0.25,
  maxSectorWeight: 0.4,
  maxDrawdownTolerance: 0.12,
  maxOrderValueEgp: 100_000,
} as const;

export const policy: Policy = {
  version: 'veritas-policy/1',
  policyId: 'nexus-baseline',
  effectiveFrom: '2026-12-01T00:00:00.000Z',
  rules: {
    maxSingleAssetWeight: DEMO_LIMITS.maxSingleAssetWeight,
    maxSectorWeight: DEMO_LIMITS.maxSectorWeight,
    maxDrawdownTolerance: DEMO_LIMITS.maxDrawdownTolerance,
    maxOrderValueEgp: DEMO_LIMITS.maxOrderValueEgp,
    requiredEvidence: ['marketData'],
  },
};

const PRIVATE_DIR = process.env.NEXUS_SIGNING_PRIVATE_DIR ?? '/tmp/opencode/nexus-keys';

function loadPrivateKey(keyId: string): string | null {
  try {
    const pem = readFileSync(join(PRIVATE_DIR, `${keyId}.pem`), 'utf8');
    return createPrivateKey({ key: Buffer.from(pem), format: 'pem' })
      .export({ format: 'der', type: 'pkcs8' })
      .toString('base64');
  } catch {
    return null;
  }
}

export type Demo = {
  now: Date;
  portfolioValueEgp: number;
  sourceLabel: string;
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
  signedPassport?: SignedPassport;
  signedReceipt?: Signed<EvidenceReceipt>;
  passportSignatureCheck?: SignedPassportResult;
  receiptSignatureCheck?: SignedReceiptResult;
  explanation: ReturnType<typeof explainDecision>;
  scenarios: ReturnType<typeof runScenarios>;
  backtest: ReturnType<typeof readBacktest>;
  /**
   * Independent stress verdict. The four verdicts judge the decision under
   * the reference assumptions; this judges what happens when the fall is
   * deeper, the limit tighter, or the real per-stock history is consulted.
   * Any breach means REVIEW: human review and automation paused until the
   * equity share is lowered or the investor explicitly accepts the risk.
   */
  stress: {
    status: 'PASS' | 'REVIEW';
    failingScenarios: number;
    totalScenarios: number;
    realHistoryBreaches: boolean;
    consistentEquityShare: number;
  };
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
        maxDrawdownTolerance: DEMO_LIMITS.maxDrawdownTolerance,
        capacityBasis: { incomeStability: 'stable', emergencyFundMonths: 6 },
        liquidity: { reserveAmountEgp: 50_000, reserveMonths: 6 },
        experience: 'basic',
      },
      constraints: {
        maxSingleAssetWeight: DEMO_LIMITS.maxSingleAssetWeight,
        maxSectorWeight: DEMO_LIMITS.maxSectorWeight,
        allowedAssetClasses: ['equity', 'cash'],
        excludedSymbols: ['TABL'],
        rebalanceBandPct: 0.05,
      },
      authorization: {
        scope: 'rebalance_within_limits',
        grantedAt: '2026-12-10T09:00:00.000Z',
        expiresAt: '2027-12-10T09:00:00.000Z',
        allowAutomation: true,
        maxOrderValueEgp: DEMO_LIMITS.maxOrderValueEgp,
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

  const backtest = readBacktest();
  const tolerance = passport.intent.maxDrawdownTolerance;
  const realHistoryBreaches = Math.abs(backtest.maxDrawdown) > tolerance;
  const stress = {
    status: scenarios.failing > 0 || realHistoryBreaches ? ('REVIEW' as const) : ('PASS' as const),
    failingScenarios: scenarios.failing,
    totalScenarios: scenarios.results.length,
    realHistoryBreaches,
    consistentEquityShare: tolerance / Math.abs(backtest.maxDrawdown),
  };

  // Trusted signing: the passport is signed with the issuer key, the receipt
  // with the verifier key. Signing needs the private half, which is held
  // outside the repository; when it is absent the demo stays unsigned.
  const keyList = readKeyList() as unknown as PublicKeyEntry[];
  const issuerPrivate = loadPrivateKey('issuer-2026-12');
  const signedPassport = issuerPrivate
    ? signPassport(view, { privateKey: issuerPrivate, keyId: 'issuer-2026-12' })
    : undefined;
  const passportSignatureCheck = signedPassport
    ? verifySignedPassport(signedPassport, keyList, DEMO_NOW)
    : undefined;
  const verifierPrivate = loadPrivateKey('verifier-2026-12');
  const signedReceipt = verifierPrivate
    ? sign(receipt, { privateKey: verifierPrivate, keyId: 'verifier-2026-12' })
    : undefined;
  const receiptSignatureCheck = signedReceipt
    ? verifySignedReceipt(signedReceipt, keyList, DEMO_NOW)
    : undefined;

  return {
    now: DEMO_NOW,
    portfolioValueEgp: PORTFOLIO_VALUE_EGP,
    sourceLabel,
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
    signedPassport,
    signedReceipt,
    passportSignatureCheck,
    receiptSignatureCheck,
    explanation,
    scenarios,
    backtest,
    stress,
    tampered,
  };
}

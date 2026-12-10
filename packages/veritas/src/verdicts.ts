import type { Decision, PassportView, Policy } from './schema';

export type VerdictId = 'INTENT' | 'AUTHORIZATION' | 'SUITABILITY' | 'EVIDENCE';
export type VerdictStatus = 'PASS' | 'FAIL' | 'REVIEW';

/** A finding is a reason, not a score. `FAIL` blocks, `REVIEW` asks a human. */
export type Finding = {
  code: string;
  message: string;
  severity: 'FAIL' | 'REVIEW';
};

export type Verdict = {
  id: VerdictId;
  status: VerdictStatus;
  findings: Finding[];
};

export type Evaluation = {
  verdicts: Verdict[];
  overall: VerdictStatus;
};

export type EvaluateInput = {
  decision: Decision;
  passport: PassportView;
  policy: Policy;
  now?: Date;
};

const WEIGHT_TOLERANCE = 1e-6;

function fail(code: string, message: string): Finding {
  return { code, message, severity: 'FAIL' };
}

function review(code: string, message: string): Finding {
  return { code, message, severity: 'REVIEW' };
}

function toVerdict(id: VerdictId, findings: Finding[]): Verdict {
  if (findings.some((finding) => finding.severity === 'FAIL')) {
    return { id, status: 'FAIL', findings };
  }
  if (findings.length > 0) {
    return { id, status: 'REVIEW', findings };
  }
  return { id, status: 'PASS', findings };
}

/** The stricter of the investor's limit and the verifier's limit. */
function stricter(left: number, right: number): number {
  return Math.min(left, right);
}

function checkIntent(decision: Decision, passport: PassportView, policy: Policy): Finding[] {
  const findings: Finding[] = [];
  const total = decision.holdings.reduce((sum, holding) => sum + holding.weight, 0);
  if (Math.abs(total - 1) > WEIGHT_TOLERANCE) {
    findings.push(fail('WEIGHTS_NOT_NORMALISED', `weights add up to ${total.toFixed(6)}, not 1`));
  }

  const singleLimit = stricter(
    passport.constraints.maxSingleAssetWeight,
    policy.rules.maxSingleAssetWeight,
  );
  // Cash is the residual of the portfolio, not a concentrated position, so the
  // single-asset and sector caps do not apply to it.
  for (const holding of decision.holdings) {
    if (holding.assetClass === 'cash') continue;
    if (holding.weight > singleLimit + WEIGHT_TOLERANCE) {
      findings.push(
        fail(
          'SINGLE_ASSET_LIMIT',
          `${holding.symbol} is ${holding.weight}, above the limit ${singleLimit}`,
        ),
      );
    }
  }

  const sectorLimit = stricter(passport.constraints.maxSectorWeight, policy.rules.maxSectorWeight);
  const bySector = new Map<string, number>();
  for (const holding of decision.holdings) {
    if (holding.assetClass === 'cash') continue;
    bySector.set(holding.sector, (bySector.get(holding.sector) ?? 0) + holding.weight);
  }
  for (const [sector, weight] of bySector) {
    if (weight > sectorLimit + WEIGHT_TOLERANCE) {
      findings.push(
        fail('SECTOR_LIMIT', `sector ${sector} is ${weight}, above the limit ${sectorLimit}`),
      );
    }
  }

  const allowed = new Set<string>(passport.constraints.allowedAssetClasses);
  for (const holding of decision.holdings) {
    if (!allowed.has(holding.assetClass)) {
      findings.push(
        fail(
          'ASSET_CLASS_NOT_ALLOWED',
          `${holding.symbol} is ${holding.assetClass}, which the passport does not allow`,
        ),
      );
    }
  }

  const excluded = new Set(passport.constraints.excludedSymbols);
  for (const holding of decision.holdings) {
    if (excluded.has(holding.symbol)) {
      findings.push(fail('SYMBOL_EXCLUDED', `${holding.symbol} is excluded by the passport`));
    }
  }

  return findings;
}

function checkAuthorization(
  decision: Decision,
  passport: PassportView,
  policy: Policy,
  now: Date,
): Finding[] {
  const findings: Finding[] = [];

  if (Date.parse(passport.expiresAt) <= now.getTime()) {
    findings.push(fail('PASSPORT_EXPIRED', `passport expired at ${passport.expiresAt}`));
  }
  if (Date.parse(passport.authorization.expiresAt) <= now.getTime()) {
    findings.push(
      fail('AUTHORIZATION_EXPIRED', `authorization expired at ${passport.authorization.expiresAt}`),
    );
  }

  const scope = passport.authorization.scope;
  const placesOrder = decision.action === 'buy' || decision.action === 'sell';
  if (scope === 'advisory_only' && decision.action !== 'hold') {
    findings.push(fail('SCOPE_EXCEEDED', `scope ${scope} allows hold only`));
  }
  if (scope === 'rebalance_within_limits' && placesOrder) {
    findings.push(fail('SCOPE_EXCEEDED', `scope ${scope} allows hold or rebalance only`));
  }

  const valueLimit = stricter(
    passport.authorization.maxOrderValueEgp,
    policy.rules.maxOrderValueEgp,
  );
  if (decision.orderValueEgp > valueLimit) {
    findings.push(
      fail(
        'ORDER_VALUE_LIMIT',
        `order value ${decision.orderValueEgp} EGP is above the limit ${valueLimit} EGP`,
      ),
    );
  }

  if (decision.automated && !passport.authorization.allowAutomation) {
    findings.push(
      fail('AUTOMATION_NOT_ALLOWED', 'the decision is automated but the passport forbids it'),
    );
  }

  return findings;
}

function checkSuitability(decision: Decision, passport: PassportView, policy: Policy): Finding[] {
  const findings: Finding[] = [];
  const drawdownLimit = stricter(
    passport.intent.maxDrawdownTolerance,
    policy.rules.maxDrawdownTolerance,
  );
  if (decision.estimatedMaxDrawdown > drawdownLimit + WEIGHT_TOLERANCE) {
    findings.push(
      fail(
        'DRAWDOWN_LIMIT',
        `estimated drawdown ${decision.estimatedMaxDrawdown} is above the limit ${drawdownLimit}`,
      ),
    );
  }

  const equityWeight = decision.holdings
    .filter((holding) => holding.assetClass === 'equity')
    .reduce((sum, holding) => sum + holding.weight, 0);
  if (passport.intent.horizonYears < 1 && equityWeight > 0) {
    findings.push(
      review(
        'SHORT_HORIZON_EQUITY',
        `horizon is ${passport.intent.horizonYears} years and equity is ${equityWeight}`,
      ),
    );
  }

  return findings;
}

function checkEvidence(decision: Decision, policy: Policy): Finding[] {
  const findings: Finding[] = [];
  for (const key of policy.rules.requiredEvidence) {
    const value = decision.evidence[key];
    if (value === undefined || value.trim() === '') {
      findings.push(fail('EVIDENCE_MISSING', `evidence "${key}" is missing`));
    }
  }
  return findings;
}

/**
 * Run the four verdicts. VERITAS reads the decision, the passport and the
 * policy. It does not choose assets, weights or trades.
 */
export function evaluateDecision(input: EvaluateInput): Evaluation {
  const now = input.now ?? new Date();
  const verdicts: Verdict[] = [
    toVerdict('INTENT', checkIntent(input.decision, input.passport, input.policy)),
    toVerdict(
      'AUTHORIZATION',
      checkAuthorization(input.decision, input.passport, input.policy, now),
    ),
    toVerdict('SUITABILITY', checkSuitability(input.decision, input.passport, input.policy)),
    toVerdict('EVIDENCE', checkEvidence(input.decision, input.policy)),
  ];

  return { verdicts, overall: overallOf(verdicts) };
}

/** FAIL wins over REVIEW, and REVIEW wins over PASS. */
export function overallOf(verdicts: Verdict[]): VerdictStatus {
  if (verdicts.some((verdict) => verdict.status === 'FAIL')) return 'FAIL';
  if (verdicts.some((verdict) => verdict.status === 'REVIEW')) return 'REVIEW';
  return 'PASS';
}

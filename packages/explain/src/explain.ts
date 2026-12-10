import {
  EXPLAIN_VERSION,
  type ExplainInput,
  type Explanation,
  explainInputSchema,
  type ReasonCode,
  type Section,
} from './schema';

/**
 * Why the weights were chosen, in plain Arabic.
 *
 * This package reads numbers and writes sentences. It does not choose weights,
 * and it does not judge a decision. Every number in the text comes from the
 * input, and every number is also listed in `numbers` so a reader can check it.
 */

const EPS = 1e-9;

/** A share as a percentage: 0.15 becomes "15٪", 0.1348 becomes "13.5٪". */
function pct(share: number): string {
  const value = Math.round(share * 1000) / 10;
  return `${value}٪`;
}

function money(egp: number): string {
  return `${new Intl.NumberFormat('en-US').format(Math.round(egp))} جنيه`;
}

/** Arabic counts: "سهم واحد", "سهمين", "4 أسهم", "12 سهم". */
function shares(n: number): string {
  if (n === 1) return 'سهم واحد';
  if (n === 2) return 'سهمين';
  if (n >= 3 && n <= 10) return `${n} أسهم`;
  return `${n} سهم`;
}

/** Arabic years: "سنة واحدة", "سنتين", "3 سنوات", "15 سنة". */
function years(value: number): string {
  const n = Math.round(value);
  if (n !== value) return `${value} سنة`;
  if (n === 1) return 'سنة واحدة';
  if (n === 2) return 'سنتين';
  if (n >= 3 && n <= 10) return `${n} سنوات`;
  return `${n} سنة`;
}

/** Sector labels come from the engine in English; the text shows Arabic. */
const SECTORS: Record<string, string> = {
  banks: 'البنوك',
  telecom: 'الاتصالات',
  'real estate': 'العقارات',
  industrials: 'الصناعة',
  chemicals: 'الكيماويات',
  technology: 'التكنولوجيا',
  construction: 'الإنشاءات',
  'financial services': 'الخدمات المالية',
  food: 'الأغذية',
  sovereign: 'أدوات الدين',
};

function sectorName(label: string): string {
  return SECTORS[label] ?? `قطاع ${label}`;
}

function equityOf(input: ExplainInput) {
  return input.decision.holdings.filter((holding) => holding.assetClass === 'equity');
}

function cashOf(input: ExplainInput): number {
  return input.decision.holdings
    .filter((holding) => holding.assetClass === 'cash')
    .reduce((sum, holding) => sum + holding.weight, 0);
}

function biggestSector(holdings: ExplainInput['decision']['holdings']) {
  const bySector = new Map<string, number>();
  for (const holding of holdings) {
    if (holding.assetClass === 'cash') continue;
    bySector.set(holding.sector, (bySector.get(holding.sector) ?? 0) + holding.weight);
  }
  let name = '';
  let weight = 0;
  for (const [sector, total] of bySector) {
    if (total > weight) {
      name = sector;
      weight = total;
    }
  }
  return { name, weight };
}

export function explainDecision(rawInput: ExplainInput): Explanation {
  const input = explainInputSchema.parse(rawInput);
  const { decision, intent, equityDrawdown, portfolioValueEgp } = input;

  const equity = equityOf(input);
  const equityWeight = equity.reduce((sum, holding) => sum + holding.weight, 0);
  const cash = cashOf(input);
  const tolerance = intent.maxDrawdownTolerance;
  const drawdown = equityDrawdown.atFullEquity;
  const allowsEquity = intent.constraints.allowedAssetClasses.includes('equity');
  const singleCap = intent.constraints.maxSingleAssetWeight;
  const sectorCap = intent.constraints.maxSectorWeight;
  const band = intent.constraints.rebalanceBandPct;

  const reasons: { code: ReasonCode; sentence: string }[] = [];
  const sections: Section[] = [];

  // 1. Why this split between equity and cash.
  const equitySentences: string[] = [];
  if (!allowsEquity) {
    const sentence = 'شروطك لا تسمح بالأسهم، لذلك كل المحفظة نقدًا.';
    equitySentences.push(sentence);
    reasons.push({ code: 'NO_EQUITY_ALLOWED', sentence });
  } else if (tolerance >= drawdown - EPS) {
    const sentence =
      `حد الخسارة الذي اخترته ${pct(tolerance)} أكبر من أسوأ هبوط في مؤشر EGX 30، ` +
      `وهو ${pct(drawdown)}. لذلك يمكن أن تكون كل المحفظة في أسهم.`;
    equitySentences.push(sentence);
    reasons.push({ code: 'ALL_EQUITY_TOLERANCE_ABOVE_DRAWDOWN', sentence });
  } else {
    const sentence =
      `حد الخسارة الذي اخترته ${pct(tolerance)} أصغر من أسوأ هبوط في مؤشر EGX 30، ` +
      `وهو ${pct(drawdown)}. لذلك وضعنا ${pct(equityWeight)} في الأسهم، والباقي نقدًا.`;
    equitySentences.push(sentence);
    reasons.push({ code: 'EQUITY_SHARE_FROM_TOLERANCE', sentence });
  }

  if (cash > EPS) {
    if (allowsEquity && tolerance >= drawdown - EPS) {
      const sentence =
        `بقي ${pct(cash)} نقدًا لأن سقف السهم الواحد ${pct(singleCap)} أو سقف ` +
        `القطاع ${pct(sectorCap)} لا يسمح بشراء أسهم أكثر.`;
      equitySentences.push(sentence);
      reasons.push({ code: 'CASH_RESIDUAL_FROM_CAPS', sentence });
    } else if (allowsEquity) {
      const sentence = `بقي ${pct(cash)} نقدًا. هذا هو الجزء الذي لا نستطيع وضعه في الأسهم داخل حد الخسارة.`;
      equitySentences.push(sentence);
      reasons.push({ code: 'CASH_RESIDUAL_FROM_TOLERANCE', sentence });
    }
  }
  sections.push({ id: 'equity', title: 'الأسهم والنقد', sentences: equitySentences });

  // 2. Why these weights, and not other weights.
  const weightSentences: string[] = [];
  if (equity.length > 0) {
    const sentence =
      `قسّمنا مبلغ الأسهم بالتساوي بين ${shares(equity.length)} من مؤشر EGX 30، ` +
      `ووزن كل سهم ${pct(equity[0]?.weight ?? 0)}. النموذج لا يفضّل سهمًا على آخر داخل هذا الاختيار.`;
    weightSentences.push(sentence);
    reasons.push({ code: 'EQUAL_WEIGHTS', sentence });
  }
  sections.push({ id: 'weights', title: 'الأوزان', sentences: weightSentences });

  // 3. Why the caps did or did not change the result.
  const limitSentences: string[] = [];
  const heaviest = Math.max(0, ...equity.map((holding) => holding.weight));
  if (equity.length > 0 && singleCap < 1 && heaviest >= singleCap - EPS) {
    const sentence = `خفّضنا كل سهم إلى سقف السهم الواحد ${pct(singleCap)}.`;
    limitSentences.push(sentence);
    reasons.push({ code: 'SINGLE_CAP_APPLIED', sentence });
  } else if (equity.length > 0) {
    limitSentences.push(`سقف السهم الواحد ${pct(singleCap)}، وكل سهم داخل السقف.`);
  }

  const sector = biggestSector(decision.holdings);
  if (sector.name !== '' && sector.weight >= sectorCap - EPS) {
    const sentence = `خفّضنا ${sectorName(sector.name)} إلى سقف القطاع ${pct(sectorCap)}.`;
    limitSentences.push(sentence);
    reasons.push({ code: 'SECTOR_CAP_APPLIED', sentence });
  } else if (sector.name !== '') {
    limitSentences.push(
      `أكبر قطاع لدينا ${sectorName(sector.name)} بنسبة ${pct(sector.weight)}، ` +
        `وسقف القطاع ${pct(sectorCap)}.`,
    );
  }

  if (intent.constraints.excludedSymbols.length > 0) {
    const list = intent.constraints.excludedSymbols.join('، ');
    const sentence = `لم نشترِ ${list} لأنك استبعدته.`;
    limitSentences.push(sentence);
    reasons.push({ code: 'EXCLUDED_SYMBOLS_SKIPPED', sentence });
  }
  limitSentences.push(`أفقك الزمني ${years(intent.horizonYears)}.`);
  sections.push({ id: 'limits', title: 'الحدود', sentences: limitSentences });

  // 4. The loss this portfolio can take, against the limit.
  const drawdownSentences: string[] = [];
  drawdownSentences.push(
    `الخسارة المتوقعة في أسوأ حالة ${pct(decision.estimatedMaxDrawdown)}. ` +
      `الرقم مبني على ${equityDrawdown.source}.`,
  );
  if (decision.estimatedMaxDrawdown <= tolerance + EPS) {
    const sentence = `هذه الخسارة داخل حدك ${pct(tolerance)}.`;
    drawdownSentences.push(sentence);
    reasons.push({ code: 'DRAWDOWN_UNDER_TOLERANCE', sentence });
  } else {
    const sentence = `هذه الخسارة أعلى من حدك ${pct(tolerance)}. الوزن يحتاج مراجعة قبل التنفيذ.`;
    drawdownSentences.push(sentence);
    reasons.push({ code: 'DRAWDOWN_OVER_TOLERANCE', sentence });
  }
  sections.push({ id: 'drawdown', title: 'الخسارة المتوقعة', sentences: drawdownSentences });

  // 5. Whether anything trades, and how much.
  const tradeSentences: string[] = [];
  if (decision.action === 'hold' || decision.orderValueEgp <= 0) {
    const sentence = `لا نتداول الآن: أكبر فرق في الوزن داخل النطاق المسموح ${pct(band)}.`;
    tradeSentences.push(sentence);
    reasons.push({ code: 'NO_TRADE', sentence });
  } else if (decision.orderValueEgp >= portfolioValueEgp - EPS) {
    const sentence = `نبني المحفظة من جديد: نستخدم ${money(decision.orderValueEgp)}، وهي كل المحفظة.`;
    tradeSentences.push(sentence);
    reasons.push({ code: 'TRADE_AMOUNT', sentence });
  } else {
    const sentence =
      `المبلغ الذي يتداول ${money(decision.orderValueEgp)} من أصل ${money(portfolioValueEgp)} ` +
      'في المحفظة.';
    tradeSentences.push(sentence);
    reasons.push({ code: 'TRADE_AMOUNT', sentence });
  }
  sections.push({ id: 'trade', title: 'التداول', sentences: tradeSentences });

  const headline =
    decision.action === 'hold' || decision.orderValueEgp <= 0
      ? `لا تغيير اليوم. الأوزان الحالية داخل النطاق المسموح ${pct(band)}.`
      : equityWeight > EPS
        ? `وزّعنا محفظتك ${pct(equityWeight)} في أسهم EGX 30 و${pct(cash)} نقدًا، ` +
          `لأن حد خسارتك ${pct(tolerance)} وأسوأ هبوط في السوق ${pct(drawdown)}.`
        : 'كل محفظتك نقدًا، لأن شروطك لا تسمح بالأسهم.';

  return {
    version: EXPLAIN_VERSION,
    locale: 'ar',
    headline,
    sections,
    reasons,
    numbers: {
      tolerance,
      drawdown,
      equityWeight,
      cashWeight: cash,
      singleCap,
      sectorCap,
      biggestSectorWeight: sector.weight,
      estimatedMaxDrawdown: decision.estimatedMaxDrawdown,
      orderValueEgp: decision.orderValueEgp,
      portfolioValueEgp,
      rebalanceBandPct: band,
      equityCount: equity.length,
    },
  };
}

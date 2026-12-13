import { EXPLAIN_VERSION } from '@nexus/explain';
import { PASSPORT_VERSION } from '@nexus/intent';
import { ENGINE_VERSION, UNIVERSE_VERSION } from '@nexus/portfolio';
import { SCENARIOS_VERSION } from '@nexus/scenarios';
import { POLICY_VERSION, RECEIPT_VERSION } from '@nexus/veritas';
import { buildDemo } from '../../lib/demo';
import { Card, Code, egp, Hash, pct, Row, Status } from '../components';

/**
 * Screen 2, the control center. What each engine produced, the four verdicts
 * with their findings, and the receipt that ties them together.
 */

export default function ControlScreen() {
  const demo = buildDemo();
  const {
    passport,
    decision,
    evaluation,
    receipt,
    receiptCheck,
    pin,
    scenarios,
    passportSignatureCheck,
    receiptSignatureCheck,
    stress,
  } = demo;

  const engines = [
    {
      name: '@nexus/intent',
      role: 'ملف نية المستثمر',
      version: PASSPORT_VERSION,
      facts: [
        ['الملف', demo.passport.intent.subjectId],
        ['الحد', pct(passport.intent.maxDrawdownTolerance)],
      ] as [string, string][],
      hash: passport.hash,
    },
    {
      name: '@nexus/portfolio',
      role: 'محرك المحفظة',
      version: `${ENGINE_VERSION} · ${UNIVERSE_VERSION}`,
      facts: [
        ['الأسهم', pct(scenarios.equityWeight)],
        ['النقد', pct(scenarios.cashWeight)],
      ] as [string, string][],
      hash: decision.decisionId,
    },
    {
      name: '@nexus/veritas',
      role: 'التحقق والإيصال',
      version: `${POLICY_VERSION} · ${RECEIPT_VERSION}`,
      facts: [
        ['الحكم', evaluation.overall],
        ['الإيصال', receiptCheck.reason],
      ] as [string, string][],
      hash: receipt.hash,
    },
    {
      name: '@nexus/explain',
      role: 'الشرح بالعربية',
      version: EXPLAIN_VERSION,
      facts: [
        ['أقسام', String(demo.explanation.sections.length)],
        ['أسباب', String(demo.explanation.reasons.length)],
      ] as [string, string][],
      hash: demo.explanation.reasons.map((reason) => reason.code).join(' '),
    },
    {
      name: '@nexus/scenarios',
      role: 'اختبارات ماذا لو',
      version: SCENARIOS_VERSION,
      facts: [
        ['اختبارات', String(scenarios.results.length)],
        ['خارج الحد', String(scenarios.failing)],
      ] as [string, string][],
      hash: scenarios.results.map((result) => result.id).join(' '),
    },
  ];

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-3">
        <p className="font-mono text-xs text-accent" dir="ltr">
          02 · CONTROL CENTER
        </p>
        <h1 className="text-3xl font-bold leading-tight sm:text-4xl">مركز التحكم</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted">
          الحكم النهائي، وأربعة أحكام فرعية، والإيصال الذي يربط القرار والملف والسياسة ببصمات ثابتة.
          كل سطر هنا من مخرجات المحركات.
        </p>
      </header>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-ink-soft p-5">
        <div>
          <p className="text-xs text-muted">الحكم النهائي (على الافتراض المرجعي لبيانات السوق)</p>
          <p className="mt-1 flex items-center gap-3 text-2xl font-bold">
            <Status status={evaluation.overall} />
            <span>
              {evaluation.overall === 'PASS'
                ? 'القرار داخل ما وافقت عليه'
                : evaluation.overall === 'FAIL'
                  ? 'القرار يخالف حدًا'
                  : 'يحتاج مراجعة بشرية'}
            </span>
          </p>
        </div>
        <div className="text-sm text-muted">
          <p>
            القرار <Code>{decision.decisionId}</Code>
          </p>
          <p className="mt-1">
            التداول اليوم <span className="text-paper">{egp(decision.orderValueEgp)}</span>
          </p>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        {evaluation.verdicts.map((verdict) => (
          <section key={verdict.id} className="rounded-xl border border-line bg-ink-soft p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-mono text-sm text-paper" dir="ltr">
                {verdict.id}
              </h2>
              <Status status={verdict.status} />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {verdict.id === 'INTENT'
                ? 'داخل قيود الملف: السقوف والقطاعات والاستبعاد.'
                : verdict.id === 'AUTHORIZATION'
                  ? 'داخل التفويض: النطاق وسقف المبلغ والأتمتة.'
                  : verdict.id === 'SUITABILITY'
                    ? 'الخسارة المتوقعة داخل حدك وأفقك الزمني.'
                    : 'المدخلات المطلوبة موجودة، والسياسة مطابقة لبصمتها.'}
            </p>
            {verdict.findings.length > 0 ? (
              <ul className="mt-3 flex flex-col gap-2">
                {verdict.findings.map((finding) => (
                  <li key={finding.code} className="text-xs">
                    <Code>{finding.code}</Code>
                    <p className="mt-1 text-muted">{finding.message}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-allow">لا ملاحظات.</p>
            )}
          </section>
        ))}
      </div>

      <Card title="المحركات" note="الإصدارات المقروءة من الكود، لا من نص مكتوب">
        <div className="grid gap-3 sm:grid-cols-2">
          {engines.map((engine) => (
            <div key={engine.name} className="rounded-lg border border-line p-4">
              <p className="font-mono text-xs text-accent" dir="ltr">
                {engine.name}
              </p>
              <p className="mt-1 text-sm">{engine.role}</p>
              <p className="mt-1 font-mono text-[11px] text-muted" dir="ltr">
                {engine.version}
              </p>
              <div className="mt-3">
                {engine.facts.map(([label, value]) => (
                  <Row key={label} label={label}>
                    {value}
                  </Row>
                ))}
                <Row label="من المخرجات">
                  <Hash value={engine.hash} />
                </Row>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="السياسة" note={`${demo.policy.policyId} · ${POLICY_VERSION}`}>
          <Row label="سقف السهم الواحد">{pct(demo.policy.rules.maxSingleAssetWeight)}</Row>
          <Row label="سقف القطاع">{pct(demo.policy.rules.maxSectorWeight)}</Row>
          <Row label="سقف الخسارة">{pct(demo.policy.rules.maxDrawdownTolerance)}</Row>
          <Row label="سقف قيمة الأمر">{egp(demo.policy.rules.maxOrderValueEgp)}</Row>
          <Row label="دليل مطلوب">
            <span className="font-mono text-xs" dir="ltr">
              {demo.policy.rules.requiredEvidence.join(', ')}
            </span>
          </Row>
          <Row label="بصمة السياسة">
            <Hash value={pin.hash} />
          </Row>
          <Row label="ثُبّتت في">
            <span className="font-mono text-xs" dir="ltr">
              {pin.pinnedAt}
            </span>
          </Row>
        </Card>

        <Card
          title="الإيصال"
          note={`${RECEIPT_VERSION} · ${receiptCheck.valid ? 'صالح' : 'غير صالح'}`}
        >
          <Row label="البت">
            <span className="font-mono text-xs" dir="ltr">
              {receiptCheck.reason}
            </span>
          </Row>
          <Row label="أُصدر في">
            <span className="font-mono text-xs" dir="ltr">
              {receipt.issuedAt}
            </span>
          </Row>
          <Row label="بصمة القرار">
            <Hash value={receipt.decisionHash} />
          </Row>
          <Row label="بصمة الملف">
            <Hash value={receipt.passportHash} />
          </Row>
          <Row label="بصمة السياسة">
            <Hash value={receipt.policyHash} />
          </Row>
          <Row label="بصمة الإيصال">
            <Hash value={receipt.hash} />
          </Row>
        </Card>

        <Card title="التوقيعات" note="Ed25519 · المفتاح المُعتمد في keys/public.json">
          <Row label="بصمة إيصال المستثمر (issuer)">
            <span className="font-mono text-xs" dir="ltr">
              {passportSignatureCheck ? passportSignatureCheck.reason : 'غير متاحة'}
            </span>
          </Row>
          <Row label="بصمة إيصال التقرير (verifier)">
            <span className="font-mono text-xs" dir="ltr">
              {receiptSignatureCheck ? receiptSignatureCheck.reason : 'غير متاحة'}
            </span>
          </Row>
        </Card>
      </div>

      <Card
        title="اختبارات الضغط — حكم مستقل عن الحكم المرجعي"
        note="هبوط أعمق وحد أشد وتاريخ الأسعار الفعلي"
      >
        <div className="flex items-center justify-between gap-3">
          <Status status={stress.status} />
          <span className="text-sm text-muted">
            {stress.failingScenarios} من {stress.totalScenarios} سيناريوهات تتجاوز حدّك
          </span>
        </div>
        <div className="mt-4">
          <Row label="التاريخ الفعلي للأسهم (REAL) يتجاوز الحد">
            {stress.realHistoryBreaches ? 'نعم — تراجع فعلي أعمق من حدّك' : 'لا'}
          </Row>
          <Row label="حصة الأسهم المنسجمة مع حدّك تاريخيًا">{pct(stress.consistentEquityShare)}</Row>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          الحكم المرجعي PASS لا يعني أن الخطة آمنة تحت الضغط: عند تجاوز أي اختبار ضغط لحدّ الخسارة
          تكون النتيجة REVIEW — مراجعة بشرية وتوقف الأتمتة، إما بخفض حصة الأسهم أو بقبول صريح من
          المستثمر بالمخاطر. لا تنفيذ تلقائي فوق REVIEW.
        </p>
      </Card>

      <Card title="حقائق عن القرار" note="مقروءة من مخرجات المحرك، لا مكتوبة بيد">
        <Row label="قيمة المحفظة">{egp(demo.portfolioValueEgp)}</Row>
        <Row label="قيمة الأمر">{egp(decision.orderValueEgp)}</Row>
        <Row label="أقصى خسارة مقدرة">{pct(decision.estimatedMaxDrawdown)}</Row>
        <Row label="سقف الملف">{egp(demo.passport.authorization.maxOrderValueEgp)}</Row>
        <Row label="سقف السياسة">{egp(demo.policy.rules.maxOrderValueEgp)}</Row>
        <Row label="حالة الأتمتة">{decision.automated ? 'آلي' : 'يدوي'}</Row>
        <Row label="مصدر البيانات">{demo.sourceLabel}</Row>
      </Card>
    </main>
  );
}

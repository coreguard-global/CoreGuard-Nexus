import Link from 'next/link';
import { buildDemo } from '../lib/demo';
import { Card, Code, egp, Hash, pct, Row, Status } from './components';

/**
 * Screen 1, the investor. What the investor agreed to, the plan the engine
 * proposed, why it looks like this in plain Arabic, and what a deeper fall or a
 * tighter limit would do to it.
 */

const KIND_LABEL: Record<string, string> = {
  deeper_fall: 'هبوط أعمق',
  tighter_limit: 'حد أقل',
};

export default function InvestorScreen() {
  const demo = buildDemo();
  const { passport, market, decision, scenarios, explanation, backtest } = demo;
  const equity = demo.scenarios.equityWeight;
  const cash = demo.scenarios.cashWeight;

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-3">
        <p className="font-mono text-xs text-accent" dir="ltr">
          01 · INVESTOR
        </p>
        <h1 className="text-3xl font-bold leading-tight sm:text-4xl">شاشة المستثمر</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted">
          ما وافقت عليه، وما اقترحه المحرك، والسبب بلغة واضحة. كل رقم هنا مقروء من نتائج المحركات في
          هذا المستودع.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card
          title="ما وافقت عليه"
          note={`النسخة ${passport.version} · صادرة في ${passport.issuedAt.slice(0, 10)}`}
        >
          <Row label="رقم المستثمر">
            <span dir="ltr" className="font-mono text-xs">
              {passport.intent.subjectId}
            </span>
          </Row>
          <Row label="الهدف">{passport.intent.goals[0]?.label}</Row>
          <Row label="مبلغ الهدف">{egp(passport.intent.goals[0]?.targetAmountEgp ?? 0)}</Row>
          <Row label="الأفق">{passport.intent.horizonYears} سنوات</Row>
          <Row label="أقصى خسارة تقبلها">{pct(passport.intent.maxDrawdownTolerance)}</Row>
          <Row label="الصلاحية">{passport.authorization.scope}</Row>
          <Row label="الأتمتة">{passport.authorization.allowAutomation ? 'مسموحة' : 'موقوفة'}</Row>
          <Row label="بصمة الملف">
            <Hash value={passport.hash} />
          </Row>
        </Card>

        <Card title="السوق الذي قاس عليه المحرك" note={market.source}>
          <Row label="عدد الجلسات">{market.sessions}</Row>
          <Row label="الفترة">
            <span dir="ltr" className="font-mono text-xs">
              {market.firstDate} → {market.lastDate}
            </span>
          </Row>
          <Row label="القمة">{market.peakDate}</Row>
          <Row label="القاع">{market.troughDate}</Row>
          <Row label="أسوأ هبوط مقاس (SYNTHETIC — سلسلة اصطناعية)">{pct(market.atFullEquity)}</Row>
          <Row label="مصدر بيانات السوق">{demo.sourceLabel}</Row>
        </Card>
      </div>

      <Card
        title="الخطة المقترحة"
        note={`قرار ${decision.decisionId} · ${decision.action} · ${decision.automated ? 'آلي' : 'بيد المستثمر'}`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-2 py-2 text-right font-normal">السهم</th>
                <th className="px-2 py-2 text-right font-normal">القطاع</th>
                <th className="px-2 py-2 text-left font-normal">الوزن</th>
              </tr>
            </thead>
            <tbody>
              {decision.holdings.map((holding) => (
                <tr key={holding.symbol} className="border-b border-line/60">
                  <td className="whitespace-nowrap px-2 py-2 font-mono text-xs" dir="ltr">
                    {holding.symbol}
                  </td>
                  <td className="px-2 py-2 text-muted">{holding.sector}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-left font-mono text-xs" dir="ltr">
                    {pct(holding.weight)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4">
          <Row label="الأسهم">{pct(equity)}</Row>
          <Row label="النقد">{pct(cash)}</Row>
          <Row label="قيمة المحفظة">{egp(demo.portfolioValueEgp)}</Row>
          <Row label="قيمة التداول اليوم">{egp(decision.orderValueEgp)}</Row>
          <Row label="الخسارة المتوقعة في أسوأ حالة">{pct(decision.estimatedMaxDrawdown)}</Row>
        </div>
      </Card>

      <Card title="لماذا هذه الأوزان" note="من محرك التفسير، بنفس الأرقام أعلاه">
        <p className="text-base leading-relaxed">{explanation.headline}</p>
        <div className="mt-4 flex flex-col gap-4">
          {explanation.sections.map((section) => (
            <div key={section.id}>
              <h3 className="text-xs font-semibold text-accent">{section.title}</h3>
              <ul className="mt-1 flex list-disc flex-col gap-1 pr-5 text-sm leading-relaxed text-muted">
                {section.sentences.map((sentence) => (
                  <li key={sentence}>{sentence}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {explanation.reasons.map((reason) => (
            <Code key={reason.code}>{reason.code}</Code>
          ))}
        </div>
      </Card>

      <Card
        title="ماذا لو"
        note={`${scenarios.failing} من ${scenarios.results.length} اختبارات تخرج عن حدك عند الأوزان الحالية`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                <th className="px-2 py-2 text-right font-normal">الاختبار</th>
                <th className="px-2 py-2 text-left font-normal">الخسارة</th>
                <th className="px-2 py-2 text-left font-normal">الهامش</th>
                <th className="px-2 py-2 text-left font-normal">الحكم</th>
              </tr>
            </thead>
            <tbody>
              {scenarios.results.map((result) => (
                <tr key={result.id} className="border-b border-line/60">
                  <td className="px-2 py-2">
                    <span>{KIND_LABEL[result.kind] ?? result.kind}</span>
                    <span className="mt-0.5 block font-mono text-[11px] text-muted" dir="ltr">
                      {pct(result.drawdownAtFullEquity)} fall · {pct(result.maxDrawdownTolerance)}{' '}
                      limit
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-left">
                    <span className="font-mono text-xs" dir="ltr">
                      {pct(result.portfolioLossPct)}
                    </span>
                    <span className="mt-0.5 block font-mono text-[11px] text-muted" dir="ltr">
                      {egp(result.portfolioLossEgp)}
                    </span>
                  </td>
                  <td
                    className={`whitespace-nowrap px-2 py-2 text-left font-mono text-xs ${result.withinLimit ? 'text-allow' : 'text-deny'}`}
                    dir="ltr"
                  >
                    {pct(result.headroomPct)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-left">
                    <Status status={result.withinLimit ? 'PASS' : 'FAIL'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          هبوط 25٪ يعني خسارة{' '}
          {pct(scenarios.results.find((r) => r.id === 'fall-25')?.portfolioLossPct ?? 0)} من محفظتك،
          أي فوق حدك. لو أردت البقاء داخل الحد عند هذا الهبوط، فأقصى وزن للأسهم هو{' '}
          {pct(scenarios.results.find((r) => r.id === 'fall-25')?.equityShareForLimit ?? 0)} قبل
          سقوف السهم والقطاع.
        </p>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          تنبيه: نجاح الخطة على الافتراض المرجعي لا يعني أمانها تحت الضغط. تجاوز اختبارات الضغط لحدّك
          يعني REVIEW: مراجعة بشرية وتوقف الأتمتة حتى تُخفَّض حصة الأسهم أو تقبل المخاطرة صراحةً.
        </p>
      </Card>

      <nav className="flex flex-wrap gap-3 text-sm">
        <Link
          href="/control"
          className="rounded-lg border border-accent/40 bg-accent/5 px-4 py-2 text-accent hover:bg-accent/10"
        >
          شاهد كيف يتحقق النظام من هذا القرار ←
        </Link>
        <Link
          href="/audit"
          className="rounded-lg border border-line px-4 py-2 text-muted hover:text-paper"
        >
          افحص الإيصال بنفسك
        </Link>
      </nav>

      <Card
        title="اختبار رجعي حقيقي على الأسهم (REAL)"
        note="أسعار فعلية معدّلة للأسهم — لا المؤشر الاصطناعي"
      >
        <Row label="الفترة">{`${backtest.firstDate} ← ${backtest.lastDate}`}</Row>
        <Row label="الجلسات المشتركة">
          {backtest.sessions} جلسة · {backtest.symbols.length} أسهم
        </Row>
        <Row label="أقصى تراجع تاريخي للمحفظة المتساوية">{pct(backtest.maxDrawdown)}</Row>
        <Row label="التقلب السنوي">{pct(backtest.annualisedVolatility)}</Row>
        <Row label="متوسط ارتباط الأسهم">{backtest.averagePairwiseCorrelation.toFixed(2)}</Row>
        <Row label="مقابل حدّك ({pct(passport.intent.maxDrawdownTolerance)})">
          <Status
            status={
              Math.abs(backtest.maxDrawdown) <= passport.intent.maxDrawdownTolerance
                ? 'PASS'
                : 'FAIL'
            }
          />
        </Row>
        <Row label="حصة الأسهم المنسجمة مع حدّك على هذه الفترة">
          {pct(passport.intent.maxDrawdownTolerance / Math.abs(backtest.maxDrawdown))}
        </Row>
        <Row label="المصدر">
          <Code>{backtest.source}</Code>
        </Row>
        <p className="mt-3 text-xs leading-relaxed text-muted">
          هذا هو الاختبار الذي لا تستطيع السلسلة الاصطناعية تقديمه: على الأسعار الفعلية كانت المحفظة
          المتساوية ستتجاوز حدّك، فتُخفَّض نسبة الأسهم أو يُطلب مراجعة بشرية قبل أي قرار. سهم ORAS مستبعَد
          لأن مصدر البيانات لا يحمل له بيانات تداول فعلية في الفترة.
        </p>
      </Card>

      <Card
        title="الرسوم والمراجعة البشرية وإيقاف الأتمتة"
        note="سياسة الخدمة — النموذج المعروض لا ينفّذ عمليات"
      >
        <Row label="الأتمتة">
          مسموحة فقط داخل حدود التفويض، وتتوقف فورًا عند أي مخالفة حد أو تجاوز اختبارات الضغط
          (REVIEW)
        </Row>
        <Row label="المراجعة البشرية">عند نتيجة FAIL أو عند طلب المستثمر، قبل أي تنفيذ</Row>
        <Row label="الرسوم">
          لا رسوم في نموذج العرض لأنه لا ينفّذ؛ عند الإطلاق تُفصح الرسوم كاملة قبل القرار
        </Row>
        <Row label="الدعم البشري">شرح ومساعدة بشرية عند الطلب إلى جانب الشرح الآلي بالعربية</Row>
      </Card>
    </main>
  );
}

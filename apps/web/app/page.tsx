const challenges = [
  {
    id: '01',
    title: 'الوصول لمستثمرين أكثر',
    body: 'توزيع عبر تطبيقات الشركاء، وتجربة محاكاة قبل أول جنيه.',
  },
  {
    id: '02',
    title: 'الثقة والوعي المالي',
    body: 'ملف نية المستثمر، تفسير كل قرار، وإمكانية إيقاف الأتمتة.',
  },
  {
    id: '03',
    title: 'تجربة ذكية',
    body: 'واجهة عربية أولًا، مناسبة للموبايل، وتسجيل من خطوات قليلة.',
  },
  {
    id: '04',
    title: 'الذكاء الاصطناعي والبيانات',
    body: 'بناء محافظ على بيانات EGX، إعادة موازنة، واختبارات تحيز.',
  },
];

const verdicts = [
  { code: 'ALLOW', tone: 'text-allow', note: 'القرار مطابق للتفويض والقيود.' },
  { code: 'DENY', tone: 'text-deny', note: 'القرار يخالف حدًا وافق عليه المستثمر.' },
  { code: 'REQUIRE_REVIEW', tone: 'text-review', note: 'القرار يحتاج مراجعة بشرية قبل التمرير.' },
  { code: 'UNKNOWN', tone: 'text-unknown', note: 'لا يمكن التحقق. لا يتحول إلى نجاح.' },
];

const steps = [
  { label: 'المستودع ومساحة العمل', state: 'done' },
  { label: 'محرك نية المستثمر', state: 'next' },
  { label: 'محرك التحقق المستقل', state: 'todo' },
  { label: 'محرك المحافظ وبيانات EGX', state: 'todo' },
  { label: 'التفسير والسيناريوهات', state: 'todo' },
  { label: 'الواجهات الثلاث', state: 'todo' },
  { label: 'الوثائق والعرض', state: 'todo' },
];

const stateLabel: Record<string, string> = {
  done: 'مكتمل',
  next: 'التالي',
  todo: 'لم يبدأ',
};

const stateTone: Record<string, string> = {
  done: 'text-allow border-allow/40',
  next: 'text-accent border-accent/40',
  todo: 'text-muted border-line',
};

export default function Home() {
  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-16 px-6 py-16">
      <header className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted" dir="ltr">
          <span className="inline-block h-2 w-2 rounded-full bg-accent" />
          <span>CoreGuard Global</span>
          <span className="text-line">/</span>
          <span>FRA Sandbox · Robo-Advisory</span>
        </div>
        <h1 className="text-4xl font-bold leading-tight sm:text-6xl">
          CoreGuard <span className="text-accent">NEXUS</span>
        </h1>
        <p className="max-w-2xl text-lg leading-relaxed text-muted">
          طبقة تحقق مستقلة بين قرار المستشار المالي الآلي والتنفيذ. لا نستبدل المستشار. نجعل كل قرار
          قابلًا للفهم، والاختبار، والتحقق.
        </p>
        <p className="max-w-2xl text-sm leading-relaxed text-muted" dir="ltr">
          Every portfolio decision should be understandable, stress-tested, suitable for the
          investor, and independently verifiable.
        </p>
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-semibold tracking-wide text-muted">نتائج التحقق</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {verdicts.map((verdict) => (
            <div key={verdict.code} className="rounded-xl border border-line bg-ink-soft p-4">
              <p className={`font-mono text-sm font-bold ${verdict.tone}`} dir="ltr">
                {verdict.code}
              </p>
              <p className="mt-2 text-sm text-muted">{verdict.note}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-semibold tracking-wide text-muted">التحديات الأربعة</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {challenges.map((challenge) => (
            <article key={challenge.id} className="rounded-xl border border-line bg-ink-soft p-5">
              <p className="font-mono text-xs text-accent" dir="ltr">
                {challenge.id}
              </p>
              <h3 className="mt-2 text-base font-semibold">{challenge.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{challenge.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-sm font-semibold tracking-wide text-muted">حالة البناء</h2>
        <ol className="flex flex-col divide-y divide-line rounded-xl border border-line bg-ink-soft">
          {steps.map((step, index) => (
            <li key={step.label} className="flex items-center justify-between gap-4 px-5 py-3">
              <span className="flex items-center gap-3 text-sm">
                <span className="font-mono text-xs text-muted" dir="ltr">
                  {String(index + 1).padStart(2, '0')}
                </span>
                {step.label}
              </span>
              <span
                className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs ${stateTone[step.state]}`}
              >
                {stateLabel[step.state]}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className="rounded-xl border border-accent/30 bg-accent/5 p-5">
        <h2 className="text-sm font-semibold text-accent">حدود صريحة</h2>
        <ul className="mt-3 flex list-disc flex-col gap-2 pr-5 text-sm leading-relaxed text-muted">
          <li>لا تداول حقيقي، ولا تكامل مع وسيط مرخص، ولا اتصال مباشر ببورصة EGX.</li>
          <li>لا ادعاء اعتماد من الهيئة العامة للرقابة المالية.</li>
          <li>لا ادعاء أننا الأول في مصر قبل مسح منافسين شامل.</li>
          <li>كل رقم في هذا المستودع قابل لإعادة الحساب من الكود.</li>
        </ul>
      </section>

      <footer className="flex flex-col gap-2 border-t border-line pt-6 text-xs text-muted">
        <p dir="ltr">CoreGuard NEXUS · TypeScript · MIT</p>
        <p dir="ltr">
          <a
            className="text-accent hover:underline"
            href="https://github.com/coreguard-global/CoreGuard-Nexus"
          >
            github.com/coreguard-global/CoreGuard-Nexus
          </a>
        </p>
      </footer>
    </main>
  );
}

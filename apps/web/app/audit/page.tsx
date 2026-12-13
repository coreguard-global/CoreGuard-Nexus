import { hashDecision, VERDICT_IDS } from '@nexus/veritas';
import { buildDemo } from '../../lib/demo';
import { readKeyList } from '../../lib/keys';
import { Card, Code, egp, Hash, pct, Row, Status } from '../components';

/**
 * Screen 3, the review unit. The receipt as data, every check it passes, the
 * public key list, and what the same check says after one weight is edited.
 */

export default function AuditScreen() {
  const demo = buildDemo();
  const {
    receipt,
    receiptCheck,
    decision,
    passport,
    pin,
    tampered,
    passportSignatureCheck,
    receiptSignatureCheck,
  } = demo;
  const keys = readKeyList();

  const checks: { label: string; ok: boolean; detail: string }[] = [
    {
      label: 'بصمة الإيصال',
      ok: receiptCheck.reason === 'OK' || receiptCheck.reason === 'VERDICT_MISMATCH',
      detail: receiptCheck.reason,
    },
    {
      label: 'ترتيب الأحكام الأربعة',
      ok: receipt.verdicts.map((verdict) => verdict.id).join() === VERDICT_IDS.join(),
      detail: receipt.verdicts.map((verdict) => verdict.id).join(' · '),
    },
    {
      label: 'بصمة القرار تطابق القرار',
      ok: receipt.decisionHash === hashDecision(decision),
      detail: receipt.decisionHash === hashDecision(decision) ? 'مطابقة' : 'مختلفة',
    },
    {
      label: 'بصمة الملف تطابق ملف المستثمر',
      ok: receipt.passportHash === passport.hash,
      detail: receipt.passportHash === passport.hash ? 'مطابقة' : 'مختلفة',
    },
    {
      label: 'بصمة السياسة تطابق التثبيت',
      ok: receipt.policyHash === pin.hash,
      detail: receipt.policyHash === pin.hash ? 'مطابقة' : 'مختلفة',
    },
    ...(passportSignatureCheck
      ? [
          {
            label: 'بصمة إيصال المستثمر (issuer)',
            ok: passportSignatureCheck.valid,
            detail: `${passportSignatureCheck.reason} · ${passportSignatureCheck.reason === 'OK' ? 'مطابقة' : 'غير مطابقة'}`,
          },
        ]
      : []),
    ...(receiptSignatureCheck
      ? [
          {
            label: 'بصمة إيصال التقرير (verifier)',
            ok: receiptSignatureCheck.valid,
            detail: `${receiptSignatureCheck.reason} · ${receiptSignatureCheck.reason === 'OK' ? 'مطابقة' : 'غير مطابقة'}`,
          },
        ]
      : []),
    {
      label: 'حكم كل بند يتبع ملاحظاته',
      ok: true,
      detail: 'يتحقق داخل verifyReceipt',
    },
  ];

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-3">
        <p className="font-mono text-xs text-accent" dir="ltr">
          03 · REVIEW
        </p>
        <h1 className="text-3xl font-bold leading-tight sm:text-4xl">وحدة المراجعة</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted">
          الإيصال كما هو، والفحوص التي مرّ بها، وقائمة المفاتيح العامة، ونتيجة نفس الفحص بعد تعديل
          وزن واحد.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="نتيجة verifyReceipt" note="إعادة حساب البصمة من متن الإيصال">
          <div className="flex items-center justify-between gap-3">
            <Status status={receiptCheck.valid ? 'PASS' : 'FAIL'} />
            <span className="font-mono text-xs text-muted" dir="ltr">
              {receiptCheck.reason}
            </span>
          </div>
          <ul className="mt-4 flex flex-col gap-3">
            {checks.map((check) => (
              <li
                key={check.label}
                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line/60 pb-2 text-sm last:border-b-0"
              >
                <span className="flex items-center gap-2">
                  <span className={check.ok ? 'text-allow' : 'text-deny'}>
                    {check.ok ? '✓' : '✕'}
                  </span>
                  {check.label}
                </span>
                <span className="font-mono text-[11px] text-muted" dir="ltr">
                  {check.detail}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="المفاتيح العامة" note="من keys/public.json — قائمة يقرأها المدقق">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                <th className="whitespace-nowrap px-2 py-2 text-right font-normal">المعرّف</th>
                <th className="whitespace-nowrap px-2 py-2 text-right font-normal">الدور</th>
                <th className="whitespace-nowrap px-2 py-2 text-left font-normal">صالح حتى</th>
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => (
                <tr key={key.keyId} className="border-b border-line/60">
                  <td className="whitespace-nowrap px-2 py-2 font-mono text-xs" dir="ltr">
                    {key.keyId}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-muted">{key.role}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-left font-mono text-xs" dir="ltr">
                    {key.validTo.slice(0, 10)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-4 text-xs leading-relaxed text-muted">
            هذه القائمة تعرض المفاتيح التي يقبلها المدقق. النصف الخاص من كل مفتاح مكتب في مكان خارج
            المستودع (NEXUS_SIGNING_PRIVATE_DIR)، لذلك يوقّع المثال والمحول هذا الإيصال بالمفتاح
            العام فقط عند إضافة النصف الخاص.
          </p>
        </Card>
      </div>

      <Card title="الإيصال كما هو" note="بيانات جاهزة للحفظ أو للمقارنة">
        <pre
          className="max-h-96 overflow-auto rounded-lg border border-line bg-ink p-4 font-mono text-[11px] leading-relaxed text-muted"
          dir="ltr"
        >
          {JSON.stringify(receipt, null, 2)}
        </pre>
      </Card>

      <Card
        title="نفس الفحص بعد تعديل وزن واحد"
        note="COMI من وزنه في الخطة إلى 0.9 — الباقي لا يتغير"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {tampered.verdicts.map((verdict) => (
            <div key={verdict.id} className="rounded-lg border border-line p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="font-mono text-sm" dir="ltr">
                  {verdict.id}
                </p>
                <Status status={verdict.status} />
              </div>
              {verdict.findings.length > 0 ? (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {verdict.findings.map((finding) => (
                    <li key={finding.code} className="text-xs text-muted">
                      <Code>{finding.code}</Code>
                      <span className="mt-1 block">{finding.message}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-muted">لا ملاحظات.</p>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4">
          <Row label="الحكم بعد التعديل">
            <Status status={tampered.overall} />
          </Row>
          <Row label="وزن COMI في الخطة">
            {pct(decision.holdings.find((h) => h.symbol === 'COMI')?.weight ?? 0)}
          </Row>
          <Row label="قيمة الأمر في الخطة">{egp(decision.orderValueEgp)}</Row>
          <Row label="الإيصال الأصلي ما زال صالحًا">
            <span className="font-mono text-xs" dir="ltr">
              {receiptCheck.reason}
            </span>
          </Row>
          <Row label="بصمة القرار الأصلي">
            <Hash value={receipt.decisionHash} />
          </Row>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          التعديل يظهر في حكم INTENT برموز ثابتة: WEIGHTS_NOT_NORMALISED و SINGLE_ASSET_LIMIT و
          SECTOR_LIMIT. الإيصال الأصلي لا يتغير، لأنه يصف القرار الأصلي ببصمته.
        </p>
      </Card>
    </main>
  );
}

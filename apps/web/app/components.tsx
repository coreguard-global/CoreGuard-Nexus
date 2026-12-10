import type { ReactNode } from 'react';

/** Small building blocks shared by the three screens. */

export function pct(share: number, digits = 1): string {
  const value = (share * 100).toFixed(digits).replace(/\.0+$/, '');
  return `${value}٪`;
}

export function egp(value: number): string {
  return `${new Intl.NumberFormat('en-US').format(Math.round(value))} جنيه`;
}

export function short(hash: string): string {
  return `${hash.slice(0, 16)}…`;
}

export function Hash({ value }: { value: string }) {
  return (
    <span className="break-all font-mono text-xs text-muted" dir="ltr" title={value}>
      {value}
    </span>
  );
}

const tones: Record<string, string> = {
  PASS: 'border-allow/50 text-allow',
  FAIL: 'border-deny/50 text-deny',
  REVIEW: 'border-review/50 text-review',
};

export function Status({ status }: { status: 'PASS' | 'FAIL' | 'REVIEW' }) {
  return (
    <span
      className={`rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold ${tones[status] ?? ''}`}
      dir="ltr"
    >
      {status}
    </span>
  );
}

export function Card({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-line bg-ink-soft p-5">
      <h2 className="text-sm font-semibold tracking-wide text-muted">{title}</h2>
      {note ? <p className="mt-1 text-xs leading-relaxed text-muted">{note}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line/60 py-2 text-sm last:border-b-0">
      <span className="text-muted">{label}</span>
      <span className="text-left">{children}</span>
    </div>
  );
}

export function Code({ children }: { children: ReactNode }) {
  return (
    <span
      className="rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-muted"
      dir="ltr"
    >
      {children}
    </span>
  );
}

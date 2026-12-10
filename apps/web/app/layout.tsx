import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'CoreGuard NEXUS — التحقق المستقل من قرارات الاستثمار الآلي',
  description:
    'طبقة تحقق مستقلة بين قرار المستشار المالي الآلي والتنفيذ. كل قرار قابل للفهم والاختبار والتحقق.',
};

const screens = [
  { href: '/', label: 'شاشة المستثمر' },
  { href: '/control', label: 'مركز التحكم' },
  { href: '/audit', label: 'وحدة المراجعة' },
];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <header className="border-b border-line">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
            <Link href="/" className="flex items-baseline gap-2">
              <span className="text-lg font-bold">CoreGuard NEXUS</span>
              <span className="font-mono text-xs text-muted" dir="ltr">
                demo
              </span>
            </Link>
            <nav className="flex flex-wrap gap-2 text-sm">
              {screens.map((screen) => (
                <Link
                  key={screen.href}
                  href={screen.href}
                  className="rounded-lg border border-line px-3 py-1.5 text-muted transition hover:border-accent/50 hover:text-paper"
                >
                  {screen.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        {children}
        <footer className="mx-auto flex max-w-5xl flex-col gap-1 border-t border-line px-6 py-8 text-xs text-muted">
          <p>عرض تجريبي ببيانات محسوبة من الكود. لا تداول حقيقي، ولا اعتماد من الهيئة.</p>
          <p dir="ltr" className="font-mono">
            github.com/coreguard-global/CoreGuard-Nexus
          </p>
        </footer>
      </body>
    </html>
  );
}

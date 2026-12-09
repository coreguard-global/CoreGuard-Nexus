import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'CoreGuard NEXUS — التحقق المستقل من قرارات الاستثمار الآلي',
  description:
    'طبقة تحقق مستقلة بين قرار المستشار المالي الآلي والتنفيذ. كل قرار قابل للفهم والاختبار والتحقق.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}

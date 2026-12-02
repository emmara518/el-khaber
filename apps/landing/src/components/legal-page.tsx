import Link from 'next/link';

import { IconChevronLeft, IconShieldCheck } from './icon';
import { SiteFooter } from './site-footer';

import type { ReactNode } from 'react';

import { legalMeta } from '@/content/legal';

export type LegalPageId = 'privacy' | 'terms' | 'support';

const LEGAL_NAV: ReadonlyArray<{ id: LegalPageId; href: string; label: string }> = [
  { id: 'privacy', href: '/privacy', label: 'الخصوصية' },
  { id: 'terms', href: '/terms', label: 'الشروط' },
  { id: 'support', href: '/support', label: 'الدعم' },
];

type LegalPageProps = {
  current: LegalPageId;
  title: string;
  intro: string;
  children: ReactNode;
};

/**
 * Shared shell for the privacy, terms, and support pages.
 * Arabic-first, RTL, same tokens and typography as the landing page.
 */
export function LegalPage({ current, title, intro, children }: LegalPageProps) {
  return (
    <div className="legal-page">
      <a href="#legal-main" className="skip-link">
        تخطَّ إلى المحتوى
      </a>

      <header className="legal-topbar">
        <div className="shell legal-topbar-inner">
          <Link href="/" className="legal-brand" aria-label="الخبير — الصفحة الرئيسية">
            <span className="legal-brand-mark" aria-hidden="true">
              <IconShieldCheck size={19} />
            </span>
            <span>الخبير</span>
          </Link>

          <nav className="legal-nav" aria-label="صفحات الخصوصية والشروط والدعم">
            {LEGAL_NAV.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="legal-nav-link"
                aria-current={current === item.id ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main id="legal-main" tabIndex={-1}>
        <div className="shell-narrow legal-main-inner">
          <nav className="legal-breadcrumb" aria-label="مسار التنقل">
            <Link href="/">الرئيسية</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{title}</span>
          </nav>

          <header className="legal-head">
            <h1>{title}</h1>
            <p className="legal-intro">{intro}</p>
            <p className="legal-meta">
              آخر تحديث:{' '}
              <time dateTime={legalMeta.effectiveDateIso}>
                {legalMeta.effectiveDateLabel}
              </time>
              <span aria-hidden="true"> · </span>
              الإصدار: {legalMeta.version}
            </p>
          </header>

          {legalMeta.reviewPending ? (
            <aside className="legal-notice" aria-label="ملاحظة قبل النشر">
              <strong>مسودة قبل الإطلاق العام.</strong> أُعدّت هذه الصفحة للاستكمال
              والمراجعة، والحقول المعلّمة بين قوسين لم يعتمدها المالك بعد. لا تُعدّ هذه
              الصفحة استشارة قانونية ولا إقرارًا بالامتثال لأي تشريع.
            </aside>
          ) : null}

          <article className="legal-prose">{children}</article>

          <aside className="legal-contact-strip">
            <div>
              <strong>هل لديك سؤال أو طلب يتعلق ببياناتك؟</strong>
              <p>
                استخدم صفحة الدعم لمعرفة قناة التواصل الحالية وخطوات طلب الوصول أو
                التصحيح أو الحذف.
              </p>
            </div>
            <Link href="/support" className="legal-contact-link">
              صفحة الدعم
              <IconChevronLeft size={16} />
            </Link>
          </aside>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

import Link from 'next/link';

import { IconShieldCheck } from './icon';

const PLATFORM_LINKS = [
  { href: '/#appliances', label: 'الأجهزة' },
  { href: '/#how', label: 'كيف يعمل' },
  { href: '/#roles', label: 'الأدوار' },
  { href: '/#trust', label: 'الثقة' },
  { href: '/#faq', label: 'أسئلة شائعة' },
] as const;

const LEGAL_LINKS = [
  { href: '/privacy', label: 'سياسة الخصوصية' },
  { href: '/terms', label: 'شروط الاستخدام' },
  { href: '/support', label: 'الدعم والتواصل' },
] as const;

/**
 * Shared footer for the marketing page and the legal/support pages.
 * Keeps the privacy, terms, and support routes reachable from every page.
 */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell site-footer-grid">
        <div className="site-footer-brand">
          <Link href="/" className="site-footer-brand-link" aria-label="الخبير — الصفحة الرئيسية">
            <span className="site-footer-mark" aria-hidden="true">
              <IconShieldCheck size={18} />
            </span>
            <span>الخبير</span>
          </Link>
          <p>
            منصة عربية لصيانة الأجهزة المنزلية: غسالات وثلاجات ومكيفات — بثلاثة أدوار:
            عميل وفني وتاجر.
          </p>
        </div>

        <nav className="site-footer-nav" aria-label="روابط المنصة">
          <span className="site-footer-heading">المنصة</span>
          <ul>
            {PLATFORM_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav className="site-footer-nav" aria-label="روابط الخصوصية والشروط والدعم">
          <span className="site-footer-heading">الخصوصية والدعم</span>
          <ul>
            {LEGAL_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="shell site-footer-bottom">
        <span>© 2026 الخبير — Al-Khabir. جميع الحقوق محفوظة.</span>
      </div>
    </footer>
  );
}

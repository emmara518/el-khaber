/**
 * Arabic-first subscription presentation (WP-6B).
 *
 * Maps backend technical values to user-facing Arabic WITHOUT ever exposing
 * raw codes (currency codes, interval enums, entitlement codes, lifecycle
 * identifiers). Only values with an approved Arabic copy are mapped; unknown
 * values are OMITTED from the rendered string — never shown raw.
 *
 * Approved mappings (CTO WP-6B):
 *   currency  EGP → "جنيه مصري"
 *   interval  month/monthly → "شهري", year/yearly/annual → "سنوي"
 *
 * Entitlement codes have no Arabic copy exposed by the API and are therefore
 * never rendered (see the subscription screen).
 */

const CURRENCY_AR: Readonly<Record<string, string>> = {
  EGP: 'جنيه مصري',
};

const INTERVAL_AR: Readonly<Record<string, string>> = {
  month: 'شهري',
  monthly: 'شهري',
  year: 'سنوي',
  yearly: 'سنوي',
  annual: 'سنوي',
};

/** Arabic label for a currency code, or null when no approved copy exists. */
export function currencyLabelAr(currency: string): string | null {
  return CURRENCY_AR[currency.trim().toUpperCase()] ?? null;
}

/** Arabic label for a billing interval, or null when no approved copy exists. */
export function intervalLabelAr(interval: string): string | null {
  return INTERVAL_AR[interval.trim().toLowerCase()] ?? null;
}

/**
 * Arabic price line (e.g. "199 جنيه مصري · شهري"). Unmapped currency and
 * interval tokens are omitted entirely so raw codes never reach the UI.
 */
export function priceLineAr(price: number, currency: string, interval: string): string {
  const currencyAr = currencyLabelAr(currency);
  const intervalAr = intervalLabelAr(interval);
  const amount = Number.isFinite(price)
    ? new Intl.NumberFormat('en-US').format(price)
    : String(price);
  const parts: string[] = [currencyAr !== null ? `${amount} ${currencyAr}` : amount];
  if (intervalAr !== null) parts.push(intervalAr);
  return parts.join(' · ');
}

/**
 * Honest empty-state copy for the subscription surface sections
 * (docs/04 §23: empty = clear explanation + useful CTA).
 *
 * Commercial safety (docs/08 §15): the empty-plans copy NEVER promises
 * prices, activation timing, or plan availability — it only explains what
 * the section shows and that plans appear once the admin enables them.
 */
export function subscriptionEmptyStateAr(
  section: 'plans' | 'requests',
): { readonly title: string; readonly body: string } {
  if (section === 'plans') {
    return {
      title: 'لا توجد باقات متاحة حاليًا.',
      body: 'سنعرض الباقات هنا بمجرد إتاحتها من الإدارة. يمكنك أيضًا إعادة المحاولة.',
    };
  }
  return {
    title: 'لا توجد طلبات دفع سابقة.',
    body: 'ستظهر طلبات الدفع هنا بعد إرسال أول طلب اشتراك.',
  };
}

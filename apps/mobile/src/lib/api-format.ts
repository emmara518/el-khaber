/**
 * Arabic display formatting for API timestamps/numbers (Task 10J).
 *
 * Real API data arrives as ISO-8601 timestamps; the existing screens
 * render Arabic-relative labels ("اليوم ٢:٠٥ م"). Formatting is a pure
 * adapter concern — presentation code never formats raw API values.
 * Uses Intl with an 'ar' locale (Arabic-Indic digits) and falls back to
 * a plain deterministic rendering when Intl is unavailable.
 */

const LOCALE = 'ar-EG';

function safeFormat(date: Date, options: Intl.DateTimeFormatOptions): string {
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(LOCALE, options).format(date);
  } catch {
    // Deterministic fallback (no locale data available).
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'] as const;

/** 12 → '١٢' (Arabic-Indic digits for display copy). */
export function toArabicDigits(value: number): string {
  return String(value)
    .split('')
    .map((ch) => (ch >= '0' && ch <= '9' ? ARABIC_DIGITS[Number(ch)] : ch))
    .join('');
}

/**
 * Canonical user-facing number formatting: Arabic-Indic digits with
 * Arabic locale grouping. Never use this for identifiers, codes, API
 * payloads or calculations.
 */
export function formatArNumber(value: number): string {
  if (!Number.isFinite(value)) return '';
  try {
    return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(value);
  } catch {
    return toArabicDigits(Math.trunc(value));
  }
}

/** Canonical decimal formatting (fixed digits) for ratings and similar. */
export function formatArDecimal(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '';
  try {
    return new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    return toArabicDigits(Number(value.toFixed(digits)));
  }
}

/**
 * Price display policy: Latin grouped digits beside the Arabic currency
 * word (the existing documented bidi-stable rendering). Prices are not
 * converted to Arabic-Indic digits; no slug/identifier may use this.
 */
export function formatArPrice(value: number): string {
  if (!Number.isFinite(value)) return '';
  try {
    return `${new Intl.NumberFormat('en-US').format(value)} جنيه`;
  } catch {
    return `${String(value)} جنيه`;
  }
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** '٢:٠٥ م' — clock time only. */
export function formatArTime(iso: string): string {
  return safeFormat(new Date(iso), { hour: 'numeric', minute: '2-digit' });
}

/** '٢٠ سبتمبر' — day + month name. */
export function formatArDate(iso: string): string {
  return safeFormat(new Date(iso), { day: 'numeric', month: 'long' });
}

/** 'اليوم ٢:٠٥ م' / 'غدًا ٩:٠٠ ص' / '٢٠ سبتمبر ٢:٠٥ م'. */
export function formatArDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const diffDays = Math.round((startOfDay(date) - startOfDay(now)) / 86_400_000);
  const time = formatArTime(iso);
  if (diffDays === 0) return `اليوم ${time}`;
  if (diffDays === 1) return `غدًا ${time}`;
  if (diffDays === -1) return `أمس ${time}`;
  return `${formatArDate(iso)} ${time}`;
}

/** Year component for "عضو منذ …" style copy. */
export function formatArYear(iso: string): string {
  const year = new Date(iso).getFullYear();
  if (Number.isNaN(year)) return '';
  return toArabicDigits(year);
}

/** Local-calendar "is this timestamp today?" (counter derivation). */
export function isToday(iso: string): boolean {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

/**
 * Join only the non-empty parts with a separator (default ' · ').
 *
 * Presentation truth: a missing field must never leave a dangling separator
 * (e.g. "تكييفات · "). Empty/whitespace parts are dropped entirely, so the
 * caller renders exactly the metadata that actually exists.
 */
export function joinNonEmpty(parts: ReadonlyArray<string | null | undefined>, separator = ' · '): string {
  return parts
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(separator);
}

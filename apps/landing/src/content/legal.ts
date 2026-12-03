/**
 * Owner-supplied legal facts.
 *
 * These facts are deliberately NOT invented. Every `value` is `null` until the
 * product owner confirms the real detail; the UI then renders the matching
 * `placeholder`, clearly marked. Set `value` to the confirmed fact and keep the
 * placeholder text for future audits.
 *
 * See the Gate 6 owner-actions evidence file generated with this change for the
 * list of decisions that must be supplied before public launch.
 */

export type OwnerFact = {
  /** Confirmed fact. `null` means the owner has not supplied it yet. */
  readonly value: string | null;
  /** Neutral, clearly marked placeholder shown while `value` is `null`. */
  readonly placeholder: string;
  /** Shorter placeholder for labelled lists and cards. */
  readonly shortPlaceholder: string;
};

export const ownerFacts = {
  entityName: {
    value: 'الخبير' as string | null,
    placeholder: '[اسم الجهة المشغّلة — يُستكمل من المالك]',
    shortPlaceholder: '[اسم الجهة]',
  },
  jurisdiction: {
    value: 'جمهورية مصر العربية' as string | null,
    placeholder: '[الدولة والاختصاص القضائي — يُستكمل من المالك]',
    shortPlaceholder: '[الاختصاص]',
  },
  supportEmail: {
    value: 'emmara518@gmail.com' as string | null,
    placeholder: '[البريد الإلكتروني للدعم — يُستكمل من المالك]',
    shortPlaceholder: '[البريد]',
  },
  postalAddress: {
    value: 'القاهرة، جمهورية مصر العربية' as string | null,
    placeholder: '[العنوان المسجّل — يُستكمل من المالك]',
    shortPlaceholder: '[العنوان]',
  },
  commercialRegistration: {
    value: null as string | null,
    placeholder: '[رقم السجل التجاري — يُستكمل من المالك إن وجب]',
    shortPlaceholder: '[رقم السجل]',
  },
} as const;

export type OwnerFactKey = keyof typeof ownerFacts;

export const legalMeta = {
  effectiveDateIso: '2026-11-30',
  effectiveDateLabel: '30 نوفمبر 2026',
  version: '1.0',
  /**
   * Cleared after owner-confirmed identity/contact facts and KYC policy were
   * applied. Missing optional registration details are not rendered.
   */
  reviewPending: false,
} as const;

/**
 * Draft legal pages must not be indexed while they still contain owner
 * placeholders. Flip automatically when `reviewPending` is cleared.
 */
export const legalRobots = legalMeta.reviewPending
  ? ({ index: false, follow: false } as const)
  : ({ index: true, follow: true } as const);

export function isOwnerFactMissing(fact: OwnerFact): boolean {
  return fact.value === null || fact.value.trim().length === 0;
}

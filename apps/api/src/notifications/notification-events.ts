/**
 * Notification event content (Task 10M).
 *
 * Single, central, server-side source for the Arabic product-safe copy of
 * every business event wired to the existing Notification persistence. No
 * database ids, UUIDs, Prisma errors, hostnames, or internal identifiers
 * are ever placed in user-facing content (docs/10 §24, Task 10M §9).
 *
 * Approved notification concepts — docs/02_PRODUCT.md §3.12:
 *   - Service request status changes
 *   - Technician contact/arrival updates
 *   - Subscription events
 *   - Important platform messages (admin operational — Task 10K)
 *
 * `type` stays within the constrained set already used by the system
 * (`request_status`, `subscription`); no new taxonomy is invented here.
 */

import type { NotificationContent } from './notifications.service';
import type { ServiceRequestStatusValue } from '@khabir/shared-validation';

/** Approved lifecycle statuses including the distinct terminal `rejected`. */
type RequestStatusWithRejected = ServiceRequestStatusValue | 'rejected';

/** Constrained notification `type` codes already used by the codebase. */
export const NOTIFICATION_TYPE = {
  requestStatus: 'request_status',
  subscription: 'subscription',
  verification: 'verification',
} as const;

const REQUEST_STATUS_COPY: Record<RequestStatusWithRejected, { titleAr: string; bodyAr: string }> =
  {
    pending: { titleAr: 'طلب خدمة جديد', bodyAr: 'تم استلام طلب الخدمة وسيتم مراجعته.' },
    accepted: { titleAr: 'تم قبول طلب الخدمة', bodyAr: 'قبل الفني طلبك وسيتم التواصل معك قريبًا.' },
    on_the_way: { titleAr: 'الفني في الطريق', bodyAr: 'الفني في الطريق إليك الآن.' },
    in_progress: { titleAr: 'بدأ تنفيذ الخدمة', bodyAr: 'بدأ الفني العمل على طلبك.' },
    completed: { titleAr: 'تم إكمال الخدمة', bodyAr: 'تم إكمال طلبك. يمكنك تقييم الخدمة الآن.' },
    cancelled: { titleAr: 'تم إلغاء طلب الخدمة', bodyAr: 'تم إلغاء طلب الخدمة.' },
    rejected: {
      titleAr: 'تم رفض طلب الخدمة',
      bodyAr: 'اعتذر الفني عن تنفيذ طلبك. يمكنك إنشاء طلب جديد مع فني آخر.',
    },
  };

/** Content for a service-request status transition (docs/02 §3.12). */
export function requestStatusNotification(
  toStatus: RequestStatusWithRejected,
): NotificationContent {
  const copy = REQUEST_STATUS_COPY[toStatus];
  return {
    type: NOTIFICATION_TYPE.requestStatus,
    titleAr: copy.titleAr,
    bodyAr: copy.bodyAr,
  };
}

/**
 * Content for an admin technician assignment (WP-Admin-03, docs/09 §10).
 * Same constrained `request_status` type; no internal ids in the copy.
 */
export function requestAssignedNotification(kind: 'technician' | 'customer'): NotificationContent {
  return kind === 'technician'
    ? {
        type: NOTIFICATION_TYPE.requestStatus,
        titleAr: 'تم إسناد طلب خدمة إليك',
        bodyAr: 'أسندت إليك الإدارة طلب خدمة جديدًا. راجعه واقبله من قائمة الطلبات.',
      }
    : {
        type: NOTIFICATION_TYPE.requestStatus,
        titleAr: 'تم تعيين فني لطلبك',
        bodyAr: 'عينت الإدارة فنيًا لطلب الخدمة الخاص بك. يمكنك متابعته والتواصل معه.',
      };
}

/**
 * Content for a Super Admin exceptional reopen (rejected → pending).
 * Same constrained `request_status` type; the audit reason stays in the
 * audit trail and is never exposed to end users.
 */
export function requestReopenedNotification(kind: 'technician' | 'customer'): NotificationContent {
  return kind === 'technician'
    ? {
        type: NOTIFICATION_TYPE.requestStatus,
        titleAr: 'أعيد فتح طلب خدمة',
        bodyAr: 'أعادت الإدارة فتح الطلب بعد الرفض. راجعه واقبله أو اعتذر عنه من قائمة الطلبات.',
      }
    : {
        type: NOTIFICATION_TYPE.requestStatus,
        titleAr: 'أعيد فتح طلبك',
        bodyAr: 'أعادت الإدارة فتح طلب الخدمة بعد رفض الفني. يمكنك متابعة الطلب من سجل الطلبات.',
      };
}

/** Content for a subscription activation (admin manual grant, docs/08 §17). */
export function subscriptionActivatedNotification(): NotificationContent {
  return {
    type: NOTIFICATION_TYPE.subscription,
    titleAr: 'تم تفعيل اشتراكك',
    bodyAr: 'تم تفعيل الاشتراك الخاص بك بنجاح.',
  };
}

/**
 * Content for a manual-payment approval (WP-Notifications).
 * Same constrained `subscription` type; optional admin note appended to
 * the body only (never the title). No ids or internal codes in the copy.
 */
export function paymentApprovedNotification(note?: string): NotificationContent {
  const base = 'تم اعتماد عملية الدفع وتفعيل الاشتراك.';
  const trimmed = note?.trim() ?? '';
  return {
    type: NOTIFICATION_TYPE.subscription,
    titleAr: 'تم اعتماد عملية الدفع',
    bodyAr: trimmed.length > 0 ? `${base} ملاحظة: ${trimmed}` : base,
  };
}

/**
 * Content for a manual-payment rejection (WP-Notifications, AUD-005).
 * Same constrained `subscription` type; the admin-provided rejection REASON
 * is always appended to the body ("السبب: …", never the title) so the user
 * can fix and resubmit. No ids or internal codes in the copy.
 */
export function paymentRejectedNotification(reason?: string): NotificationContent {
  const base = 'تم رفض إثبات الدفع. يمكنك إرسال طلب جديد أو التواصل مع الدعم.';
  const trimmed = reason?.trim() ?? '';
  return {
    type: NOTIFICATION_TYPE.subscription,
    titleAr: 'تم رفض إثبات الدفع',
    bodyAr: trimmed.length > 0 ? `${base} السبب: ${trimmed}` : base,
  };
}

/** Content for cancellation-of-renewal (docs/08 §11, access until period end). */
export function subscriptionRenewalCancelledNotification(): NotificationContent {
  return {
    type: NOTIFICATION_TYPE.subscription,
    titleAr: 'تم إيقاف تجديد الاشتراك',
    bodyAr: 'تم إيقاف تجديد اشتراكك. يظل اشتراكك فعالًا حتى نهاية الفترة الحالية.',
  };
}

/** Content for a manual entitlement grant (docs/08 §17). */
export function entitlementGrantedNotification(nameAr: string): NotificationContent {
  return {
    type: NOTIFICATION_TYPE.subscription,
    titleAr: 'تم منحك ميزة جديدة',
    bodyAr: `تم منحك ميزة: ${nameAr}.`,
  };
}

/**
 * Verification-decision states that produce a notification (WP-2B).
 * `pending` is NOT a decision state and never notifies.
 */
export type VerificationDecision = 'verified' | 'rejected' | 'suspended';

const VERIFICATION_COPY: Record<VerificationDecision, string> = {
  verified: 'تم اعتماد حسابك بنجاح.',
  rejected: 'لم يتم اعتماد طلب التحقق. راجع البيانات وأعد المحاولة.',
  suspended: 'تم تعليق حالة التحقق لحسابك.',
};

/**
 * Content for an admin verification decision (WP-2B). The approved Arabic
 * copy is the only content; it fills both required fields so no additional
 * copy is invented. WP-Admin-02: an optional review reason is appended to
 * the body (never the title) so the affected user sees why.
 */
export function verificationNotification(
  status: VerificationDecision,
  reason?: string,
): NotificationContent {
  const copy = VERIFICATION_COPY[status];
  const trimmed = reason?.trim() ?? '';
  return {
    type: NOTIFICATION_TYPE.verification,
    titleAr: copy,
    bodyAr: trimmed.length > 0 ? `${copy} السبب: ${trimmed}` : copy,
  };
}

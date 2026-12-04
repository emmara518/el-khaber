/**
 * Navigation, permission visibility, column labels and Arabic copy for the
 * admin console. Presentation-only; the server remains the authority.
 */

import type { Tab } from './types';

import {
  IconBell,
  IconClipboard,
  IconCreditCard,
  IconDashboard,
  IconGift,
  IconLayers,
  IconScrollText,
  IconShieldCheck,
  IconStar,
  IconStore,
  IconUsers,
  IconWrench,
} from '@/components/icon';

export const TABS: ReadonlyArray<{ id: Tab; labelAr: string; Icon: typeof IconDashboard }> = [
  { id: 'metrics', labelAr: 'الرئيسية', Icon: IconDashboard },
  { id: 'users', labelAr: 'المستخدمون', Icon: IconUsers },
  { id: 'technicians', labelAr: 'الفنيون', Icon: IconWrench },
  { id: 'merchants', labelAr: 'التجار', Icon: IconStore },
  { id: 'kyc', labelAr: 'الهوية (KYC)', Icon: IconShieldCheck },
  { id: 'requests', labelAr: 'الطلبات', Icon: IconClipboard },
  { id: 'reviews', labelAr: 'التقييمات', Icon: IconStar },
  { id: 'plans', labelAr: 'خطط الاشتراك', Icon: IconLayers },
  { id: 'payments', labelAr: 'المدفوعات', Icon: IconCreditCard },
  { id: 'grants', labelAr: 'المنح', Icon: IconGift },
  { id: 'notify', labelAr: 'إشعارات', Icon: IconBell },
  { id: 'audit', labelAr: 'سجل التدقيق', Icon: IconScrollText },
];

/**
 * WP-Admin-01: tab visibility mirrors the server permission matrix
 * (docs/09_ADMIN.md §19). This is presentation-only convenience — the
 * API enforces authorization itself: 401 only when unauthenticated,
 * 403 when authenticated but not permitted, regardless of what the
 * UI shows.
 */
export const TAB_ROLES: Record<Tab, ReadonlyArray<string>> = {
  metrics: ['super_admin', 'operations_admin', 'content_admin', 'support_admin'],
  users: ['super_admin', 'operations_admin', 'support_admin'],
  technicians: ['super_admin', 'operations_admin', 'support_admin'],
  merchants: ['super_admin', 'operations_admin', 'support_admin'],
  kyc: ['super_admin', 'operations_admin'],
  requests: ['super_admin', 'operations_admin', 'support_admin'],
  reviews: ['super_admin', 'operations_admin', 'content_admin', 'support_admin'],
  // docs/09 §19 "Manage plans"/"Change pricing": super + finance only.
  // The server enforces the same matrix on /admin/plans/*.
  plans: ['super_admin', 'finance_admin'],
  payments: ['super_admin', 'operations_admin', 'support_admin'],
  grants: ['super_admin'],
  notify: ['super_admin', 'operations_admin', 'support_admin'],
  audit: ['super_admin', 'operations_admin'],
};

/**
 * WP-Admin-06: presentation-only capability matrix for row actions —
 * mirrors the server @AdminRoles decorators one-to-one (payments
 * approve/reject = super only, proof preview = super+operations,
 * review removal = super+content only, verification and request
 * ops = super+operations). The REST layer still enforces 403; this
 * only hides controls a role can never use.
 */
export const ACTIONS_ROLES: Record<
  | 'verification'
  | 'kycDecision'
  | 'paymentDecision'
  | 'proofPreview'
  | 'reviewRemoval'
  | 'requestReopen',
  ReadonlyArray<string>
> = {
  verification: ['super_admin', 'operations_admin'],
  kycDecision: ['super_admin', 'operations_admin'],
  paymentDecision: ['super_admin'],
  proofPreview: ['super_admin', 'operations_admin'],
  reviewRemoval: ['super_admin', 'content_admin'],
  requestReopen: ['super_admin'],
};

export const TAB_CONTEXT: Record<Tab, string> = {
  metrics: 'نظرة شاملة على المنصة وأولويات العمل',
  users: 'حسابات المنصة وبيانات التواصل وحالة الوصول',
  technicians: 'راجع هوية الفني وحالة توثيقه قبل اتخاذ القرار',
  merchants: 'مساحة مراجعة التجار وإدارة حالات التوثيق',
  kyc: 'مراجعة مستندات الهوية واعتماد التوثيق أو رفضه بسبب موثق',
  requests: 'تابع سير الطلبات بين العميل والفني، وتدخّل يدويًا عند الحاجة فقط',
  reviews: 'مراجعة تقييمات الخدمة والحفاظ على جودة المحتوى',
  plans: 'إدارة خطط الاشتراك: الاسم والسعر وحالة التفعيل والمزايا المرتبطة — قرارات تجارية موثقة',
  payments: 'راجع التحويل وإثبات الدفع قبل قبول الاشتراك',
  grants: 'إدارة الاشتراكات والمزايا الممنوحة يدويًا',
  notify: 'تواصل تشغيلي مباشر مع مستخدم محدد',
  audit: 'تتبّع إجراءات الإدارة والحساب المنفّذ والسجل المستهدف',
};

// Action-bearing tabs render three columns; view-only tabs (metrics,
// grants, notify, audit, plans) render two — no empty header cells
// (WP-Admin-06). Plans render a dedicated management panel instead of
// the generic table; its columns live in plans-panel.tsx.
export const COLUMNS: Record<Tab, string[]> = {
  metrics: ['المعرف', 'الملخص'],
  users: ['المعرف', 'المستخدم', 'الحالة والإجراءات'],
  technicians: ['المعرف', 'الفني', 'التوثيق'],
  merchants: ['المعرف', 'التاجر', 'التوثيق'],
  kyc: ['المعرف', 'المتقدم', 'الإجراءات'],
  requests: ['المعرف', 'الطلب', 'الإجراءات'],
  reviews: ['المعرف', 'التقييم', 'الإجراءات'],
  plans: ['المعرف', 'الخطة'],
  payments: ['المعرف', 'الدفع', 'الإجراءات'],
  grants: ['المعرف', 'الملخص'],
  notify: ['المعرف', 'الملخص'],
  audit: ['المعرف', 'الحدث'],
};

export const ROLE_AR: Readonly<Record<string, string>> = {
  customer: 'عميل',
  technician: 'فني',
  merchant: 'تاجر',
};

/** Admin role labels (WP-Admin-01): shown in the topbar, never trusted for auth. */
export const ADMIN_ROLE_AR: Readonly<Record<string, string>> = {
  super_admin: 'مدير عام',
  operations_admin: 'مدير العمليات',
  content_admin: 'مدير المحتوى',
  support_admin: 'مدير الدعم',
  finance_admin: 'المدير المالي',
};

export const STATUS_AR: Readonly<Record<string, string>> = {
  draft: 'مسودة',
  pending: 'بانتظار',
  accepted: 'مقبول',
  on_the_way: 'في الطريق',
  in_progress: 'قيد التنفيذ',
  completed: 'مكتمل',
  cancelled: 'ملغي',
  active: 'نشط',
  suspended: 'موقوف',
  verified: 'موثق',
  rejected: 'مرفوض',
  approved: 'مقبول',
  rejected_payment: 'مرفوض',
  deleted: 'محذوف',
};

/** KYC document type labels (server enum values stay untouched). */
export const KYC_DOCUMENT_TYPE_AR: Readonly<Record<string, string>> = {
  national_id_front: 'بطاقة الهوية — الوجه الأمامي',
  national_id_back: 'بطاقة الهوية — الوجه الخلفي',
  selfie: 'صورة شخصية (سيلفي)',
  commercial_register: 'السجل التجاري',
};

/** The only documented ADMIN-operational type: mandatory, never suppressed. */
export const OPERATIONAL_NOTIFICATION_TYPE = 'general';

export const NOTIFY_TEMPLATES: ReadonlyArray<{
  labelAr: string;
  titleAr: string;
  bodyAr: string;
}> = [
  {
    labelAr: 'صيانة مجدولة',
    titleAr: 'صيانة مجدولة',
    bodyAr: 'سنقوم بأعمال صيانة مجدولة قد تؤثر مؤقتًا على الخدمة. نعتذر عن أي إزعاج.',
  },
  {
    labelAr: 'تحديث مهم',
    titleAr: 'تحديث مهم',
    bodyAr: 'نعمل على تحسين الخدمة. قد تلاحظ تغييرات بسيطة خلال الفترة القادمة.',
  },
  {
    labelAr: 'متابعة طلبك',
    titleAr: 'متابعة طلبك',
    bodyAr: 'نود إعلامك بأن فريق الدعم يتابع طلبك حاليًا وسيتواصل معك عند الحاجة.',
  },
];

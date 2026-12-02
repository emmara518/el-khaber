'use client';

/**
 * Subscription-plan management panel (docs/08_SUBSCRIPTIONS.md §17,
 * docs/09_ADMIN.md §12 + §19). Presentation-only authority mirror: the
 * server enforces super_admin + finance_admin on every /admin/plans route.
 *
 * Groups the FULL plan catalogue by role and lets the OWNER decide — the
 * UI never invents pricing: edit display names, price, currency, billing
 * interval, sort order, activate/deactivate (confirmed), and
 * attach/detach entitlements with numeric limits. Every mutation is
 * audited server-side; status messages follow the console's Arabic
 * success/error patterns.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ROLE_AR } from '../constants';
import { formInput, formLabel, table } from '../styles';

import { CatalogSelect } from './catalog-select';

import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  GhostBtn,
  HintText,
  Panel,
  SectionTitle,
  SkeletonRows,
  SolidBtn,
  StatusBadge,
  mono,
  td,
  th,
} from '@/components/ui';
import { AdminApi, AdminApiError } from '@/lib/admin-api';

interface PlanEntitlement {
  id: string;
  code: string;
  nameAr: string;
  featureGroup: string;
  limitValue: number | null;
}

interface AdminPlan {
  id: string;
  role: string;
  code: string;
  nameAr: string;
  nameEn: string | null;
  billingInterval: string;
  price: number;
  currency: string;
  isActive: boolean;
  sortOrder: number;
  entitlements: PlanEntitlement[];
}

const ROLE_ORDER = ['customer', 'technician', 'merchant'] as const;

const INTERVAL_AR: Readonly<Record<string, string>> = {
  monthly: 'شهري',
  quarterly: 'ربع سنوي',
  yearly: 'سنوي',
};

function intervalLabel(interval: string): string {
  return INTERVAL_AR[interval] ?? interval;
}

function moneyLabel(plan: AdminPlan): string {
  return `${plan.price} ${plan.currency}`;
}

/** Draft state for one plan under edit; '' means "leave unchanged". */
interface PlanDraft {
  nameAr: string;
  nameEn: string;
  price: string;
  currency: string;
  billingInterval: string;
  sortOrder: string;
}

function draftFrom(plan: AdminPlan): PlanDraft {
  return {
    nameAr: plan.nameAr,
    nameEn: plan.nameEn ?? '',
    price: String(plan.price),
    currency: plan.currency,
    billingInterval: plan.billingInterval,
    sortOrder: String(plan.sortOrder),
  };
}

type Feedback = { text: string; failed: boolean } | null;

type PendingConfirm =
  | { kind: 'toggle'; plan: AdminPlan }
  | { kind: 'detach'; plan: AdminPlan; entitlement: PlanEntitlement }
  | null;

export function PlansPanel() {
  const [plans, setPlans] = useState<AdminPlan[] | null>(null);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [attachEntitlementId, setAttachEntitlementId] = useState('');
  const [attachLimit, setAttachLimit] = useState('');
  const [confirming, setConfirming] = useState<PendingConfirm>(null);
  const version = useRef(0);
  const lock = useRef(false);

  const load = useCallback(() => {
    const v = ++version.current;
    setStatus('loading');
    setError(null);
    void AdminApi.get<AdminPlan[]>('/admin/plans/manage')
      .then((data) => {
        if (v !== version.current) return;
        setPlans(data);
        setStatus('loaded');
      })
      .catch((err: unknown) => {
        if (v !== version.current) return;
        setError(err instanceof AdminApiError ? err.messageAr : 'تعذر تحميل الخطط');
        setStatus('error');
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Runs a mutation under the shared busy-lock; reloads after either outcome. */
  const run = (action: () => Promise<unknown>, successAr: string, onSuccess?: () => void) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setFeedback(null);
    void action()
      .then(() => {
        setFeedback({ text: successAr, failed: false });
        onSuccess?.();
      })
      .catch((err: unknown) => {
        setFeedback({
          text: err instanceof AdminApiError ? err.messageAr : 'فشل الإجراء',
          failed: true,
        });
      })
      .finally(() => {
        lock.current = false;
        setBusy(false);
        load();
      });
  };

  const savePlan = (plan: AdminPlan) => {
    if (draft === null) return;
    const body: Record<string, unknown> = {};
    const nameAr = draft.nameAr.trim();
    const nameEn = draft.nameEn.trim();
    const price = draft.price.trim();
    const currency = draft.currency.trim();
    const interval = draft.billingInterval.trim();
    const sortOrder = draft.sortOrder.trim();
    if (nameAr !== plan.nameAr) body['name_ar'] = nameAr;
    if (nameEn !== (plan.nameEn ?? '')) body['name_en'] = nameEn === '' ? null : nameEn;
    if (price !== String(plan.price) && price !== '') {
      const parsed = Number(price);
      if (!Number.isFinite(parsed)) {
        setFeedback({ text: 'تحقق من صحة السعر', failed: true });
        return;
      }
      body['price'] = parsed;
    }
    if (currency !== plan.currency && currency !== '') body['currency'] = currency;
    if (interval !== plan.billingInterval && interval !== '') body['billing_interval'] = interval;
    if (sortOrder !== String(plan.sortOrder) && sortOrder !== '') {
      const parsedOrder = Number(sortOrder);
      if (!Number.isInteger(parsedOrder)) {
        setFeedback({ text: 'تحقق من قيمة الترتيب', failed: true });
        return;
      }
      body['sort_order'] = parsedOrder;
    }
    if (Object.keys(body).length === 0) {
      setFeedback({ text: 'لا توجد تغييرات للحفظ', failed: false });
      return;
    }
    void run(
      () => AdminApi.patch(`/admin/plans/${plan.id}`, body),
      'تم حفظ التعديلات (موثقة في سجل التدقيق)',
      // Collapse the editor after save so the next open reads fresh data.
      () => {
        setExpandedId(null);
        setDraft(null);
      },
    );
  };

  const toggleActive = (plan: AdminPlan) => {
    void run(
      () => AdminApi.patch(`/admin/plans/${plan.id}`, { is_active: !plan.isActive }),
      plan.isActive
        ? 'تم إيقاف الخطة — لن تظهر للمستخدمين الجدد'
        : 'تم تفعيل الخطة — أصبحت متاحة للاشتراك',
    );
  };

  const attachEntitlement = (plan: AdminPlan) => {
    const entitlementId = attachEntitlementId.trim();
    if (entitlementId === '') return;
    const limitRaw = attachLimit.trim();
    const limit = limitRaw === '' ? undefined : Number(limitRaw);
    if (limit !== undefined && !Number.isInteger(limit)) {
      setFeedback({ text: 'تحقق من قيمة الحد', failed: true });
      return;
    }
    void run(
      () =>
        AdminApi.post(`/admin/plans/${plan.id}/entitlements`, {
          entitlement_id: entitlementId,
          ...(limit !== undefined ? { limit_value: limit } : {}),
        }),
      'تم إرفاق الميزة بالخطة',
    );
    setAttachEntitlementId('');
    setAttachLimit('');
  };

  /** A limit change rewrites the link: detach then attach with the new limit. */
  const updateLimit = (plan: AdminPlan, entitlement: PlanEntitlement, limitValue: number) => {
    void run(
      async () => {
        await AdminApi.delete(`/admin/plans/${plan.id}/entitlements/${entitlement.id}`);
        await AdminApi.post(`/admin/plans/${plan.id}/entitlements`, {
          entitlement_id: entitlement.id,
          limit_value: limitValue,
        });
      },
      'تم تحديث الحد',
    );
  };

  const grouped = ROLE_ORDER.map((role) => ({
    role,
    plans: plans?.filter((p) => p.role === role) ?? [],
  })).filter((group) => group.plans.length > 0);
  const totalPlans = plans?.length ?? 0;

  return (
    <>
      {feedback !== null ? (
        <div
          role="status"
          style={{
            backgroundColor: feedback.failed ? color.error.soft : color.success.soft,
            color: feedback.failed ? color.error.DEFAULT : color.success.DEFAULT,
            border: `1px solid ${feedback.failed ? '#F3C4C4' : '#BFE6CF'}`,
            borderRadius: radius.sm,
            padding: `10px ${spacing[4]}`,
            marginBottom: spacing[4],
            fontSize: 13.5,
          }}
        >
          {feedback.text}
        </div>
      ) : null}

      {status === 'loading' ? (
        <Panel>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={table}>
              <thead>
                <tr>
                  <th style={th}>الخطة</th>
                  <th style={th}>السعر</th>
                  <th style={th}>الحالة</th>
                  <th style={th}>المزايا</th>
                </tr>
              </thead>
              <SkeletonRows rows={6} cols={4} />
            </table>
          </div>
        </Panel>
      ) : null}

      {status === 'error' && error !== null ? <ErrorState message={error} onRetry={load} /> : null}

      {status === 'loaded' ? (
        totalPlans === 0 ? (
          <Panel>
            <EmptyState
              title="لا توجد خطط مسجلة"
              hint="تُنشأ الخطط من البيانات الأولية للنظام. حدّث البيانات أو راجع التهيئة."
            />
          </Panel>
        ) : (
          grouped.map((group) => (
            <Panel key={group.role} style={{ marginBottom: spacing[5] }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: spacing[3],
                  marginBottom: spacing[3],
                  flexWrap: 'wrap',
                }}
              >
                <SectionTitle>خطط {ROLE_AR[group.role] ?? group.role}</SectionTitle>
                <GhostBtn onClick={load} disabled={busy} title="تحديث البيانات">
                  تحديث
                </GhostBtn>
              </div>
              <HintText>
                تحديد السعر وتفعيل الخطة قرار تجاري باسم الإدارة؛ يُسجَّل كل تعديل في سجل التدقيق.
                إيقاف خطة نشطة يُلغي أثر مزاياها فورًا.
              </HintText>
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={table}>
                  <thead>
                    <tr>
                      <th style={th}>الخطة</th>
                      <th style={th}>السعر</th>
                      <th style={th}>الترتيب</th>
                      <th style={th}>الحالة</th>
                      <th style={th}>المزايا</th>
                      <th style={th}>الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.plans.map((plan) => (
                      <PlanRow
                        key={plan.id}
                        plan={plan}
                        busy={busy}
                        expanded={expandedId === plan.id}
                        draft={expandedId === plan.id ? draft : null}
                        onExpand={() => {
                          if (expandedId === plan.id) {
                            setExpandedId(null);
                            setDraft(null);
                          } else {
                            setExpandedId(plan.id);
                            setDraft(draftFrom(plan));
                            setAttachEntitlementId('');
                            setAttachLimit('');
                          }
                        }}
                        onDraft={(patch) => setDraft((current) => (current === null ? current : { ...current, ...patch }))}
                        onSave={() => savePlan(plan)}
                        onToggle={() => setConfirming({ kind: 'toggle', plan })}
                        onDetach={(entitlement) => setConfirming({ kind: 'detach', plan, entitlement })}
                        onUpdateLimit={(entitlement, limit) => updateLimit(plan, entitlement, limit)}
                        attachEntitlementId={attachEntitlementId}
                        attachLimit={attachLimit}
                        onAttachEntitlement={(value) => setAttachEntitlementId(value)}
                        onAttachLimit={(value) => setAttachLimit(value)}
                        onAttach={() => attachEntitlement(plan)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          ))
        )
      ) : null}

      <ConfirmDialog
        open={confirming !== null}
        busy={busy}
        title={confirming?.kind === 'detach' ? 'فصل الميزة عن الخطة' : 'تغيير حالة الخطة'}
        description={
          confirming === null
            ? ''
            : confirming.kind === 'detach'
              ? `سيتم فصل «${confirming.entitlement.nameAr}» عن «${confirming.plan.nameAr}». سيُسجَّل الإجراء في سجل التدقيق، وسفقد المشتركون هذه الميزة عبر الخطة فورًا.`
              : confirming.plan.isActive
                ? `سيتم إيقاف الخطة «${confirming.plan.nameAr}» فلن تظهر للمستخدمين الجدد، وسيُلغى أثر مزاياها فورًا. يُسجَّل الإجراء في سجل التدقيق.`
                : `سيتم تفعيل الخطة «${confirming.plan.nameAr}» وتصبح متاحة للاشتراك بالسعر المعروض (${moneyLabel(confirming.plan)}). يُسجَّل الإجراء في سجل التدقيق.`
        }
        onConfirm={() => {
          if (confirming === null) return;
          const action = confirming;
          setConfirming(null);
          if (action.kind === 'toggle') {
            toggleActive(action.plan);
          } else {
            void run(
              () =>
                AdminApi.delete(`/admin/plans/${action.plan.id}/entitlements/${action.entitlement.id}`),
              'تم فصل الميزة عن الخطة',
            );
          }
        }}
        onClose={() => setConfirming(null)}
      />
    </>
  );
}

function PlanRow({
  plan,
  busy,
  expanded,
  draft,
  onExpand,
  onDraft,
  onSave,
  onToggle,
  onDetach,
  onUpdateLimit,
  attachEntitlementId,
  attachLimit,
  onAttachEntitlement,
  onAttachLimit,
  onAttach,
}: {
  plan: AdminPlan;
  busy: boolean;
  expanded: boolean;
  draft: PlanDraft | null;
  onExpand: () => void;
  onDraft: (patch: Partial<PlanDraft>) => void;
  onSave: () => void;
  onToggle: () => void;
  onDetach: (entitlement: PlanEntitlement) => void;
  onUpdateLimit: (entitlement: PlanEntitlement, limitValue: number) => void;
  attachEntitlementId: string;
  attachLimit: string;
  onAttachEntitlement: (value: string) => void;
  onAttachLimit: (value: string) => void;
  onAttach: () => void;
}) {
  return (
    <>
      <tr className="row-enter">
        <td style={td} data-label="الخطة">
          <div style={{ fontWeight: 500 }}>{plan.nameAr}</div>
          <div style={{ color: color.text.secondary, fontSize: 12 }}>
            {plan.nameEn ?? ''} · <span style={mono}>{plan.code}</span> ·{' '}
            {intervalLabel(plan.billingInterval)}
          </div>
        </td>
        <td style={td} data-label="السعر">
          <span dir="ltr" style={mono}>
            {moneyLabel(plan)}
          </span>
        </td>
        <td style={td} data-label="الترتيب">
          {plan.sortOrder}
        </td>
        <td style={td} data-label="الحالة">
          <StatusBadge label={plan.isActive ? 'نشط' : 'غير نشط'} />
        </td>
        <td style={td} data-label="المزايا">
          {plan.entitlements.length === 0 ? (
            <span style={{ color: color.text.secondary, fontSize: 12.5 }}>لا مزايا مرتبطة</span>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[1] }}>
              {plan.entitlements.map((entitlement) => (
                <StatusBadge key={entitlement.id} label={entitlement.nameAr} />
              ))}
            </div>
          )}
        </td>
        <td style={{ ...td, whiteSpace: 'nowrap' }} data-label="الإجراءات">
          <GhostBtn onClick={onExpand}>{expanded ? 'إغلاق' : 'تحرير'}</GhostBtn>{' '}
          <GhostBtn onClick={onToggle} danger={plan.isActive} disabled={busy}>
            {plan.isActive ? 'إيقاف' : 'تفعيل'}
          </GhostBtn>
        </td>
      </tr>
      {expanded && draft !== null ? (
        <tr>
          <td colSpan={6} style={{ ...td, backgroundColor: color.surface.subtle }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: spacing[3],
              }}
            >
              <label>
                <span style={formLabel}>الاسم بالعربية</span>
                <input
                  style={formInput}
                  value={draft.nameAr}
                  maxLength={255}
                  onChange={(event) => onDraft({ nameAr: event.target.value })}
                />
              </label>
              <label>
                <span style={formLabel}>الاسم بالإنجليزية (اختياري)</span>
                <input
                  style={formInput}
                  dir="ltr"
                  value={draft.nameEn}
                  maxLength={255}
                  onChange={(event) => onDraft({ nameEn: event.target.value })}
                />
              </label>
              <label>
                <span style={formLabel}>السعر ({plan.currency})</span>
                <input
                  style={formInput}
                  dir="ltr"
                  type="number"
                  min={0}
                  step="0.01"
                  value={draft.price}
                  onChange={(event) => onDraft({ price: event.target.value })}
                />
              </label>
              <label>
                <span style={formLabel}>العملة</span>
                <input
                  style={formInput}
                  dir="ltr"
                  value={draft.currency}
                  maxLength={8}
                  onChange={(event) => onDraft({ currency: event.target.value })}
                />
              </label>
              <label>
                <span style={formLabel}>دورة الفوترة (كلمة إنكليزية صغيرة)</span>
                <input
                  style={formInput}
                  dir="ltr"
                  value={draft.billingInterval}
                  maxLength={32}
                  onChange={(event) => onDraft({ billingInterval: event.target.value })}
                />
              </label>
              <label>
                <span style={formLabel}>ترتيب العرض</span>
                <input
                  style={formInput}
                  dir="ltr"
                  type="number"
                  min={0}
                  step="1"
                  value={draft.sortOrder}
                  onChange={(event) => onDraft({ sortOrder: event.target.value })}
                />
              </label>
            </div>
            <div style={{ marginTop: spacing[3], display: 'flex', gap: spacing[2], flexWrap: 'wrap', alignItems: 'center' }}>
              <SolidBtn disabled={busy} onClick={onSave}>
                حفظ التعديلات
              </SolidBtn>
              <span style={{ color: color.text.secondary, fontSize: 12.5 }}>
                يُرسل فقط ما تغيّر فعليًا؛ الحقول الفارغة تُبقي القيمة الحالية.
              </span>
            </div>

            <div
              style={{
                height: 1,
                backgroundColor: color.border.default,
                margin: `${spacing[4]}px 0`,
              }}
            />

            <SectionTitle>المزايا المرتبطة</SectionTitle>
            {plan.entitlements.length === 0 ? (
              <HintText>لا توجد مزايا مرتبطة بهذه الخطة حاليًا.</HintText>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={table}>
                  <thead>
                    <tr>
                      <th style={th}>الميزة</th>
                      <th style={th}>الرمز</th>
                      <th style={th}>الحد</th>
                      <th style={th}>إجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.entitlements.map((entitlement) => (
                      <EntitlementRow
                        key={entitlement.id}
                        plan={plan}
                        entitlement={entitlement}
                        busy={busy}
                        onDetach={() => onDetach(entitlement)}
                        onUpdateLimit={onUpdateLimit}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div
              style={{
                marginTop: spacing[4],
                display: 'grid',
                gridTemplateColumns: 'minmax(220px, 2fr) minmax(140px, 1fr) auto',
                gap: spacing[3],
                alignItems: 'end',
              }}
            >
              <div>
                <span style={formLabel}>إرفاق ميزة</span>
                <CatalogSelect
                  label=""
                  path="/admin/entitlements"
                  value={attachEntitlementId}
                  onChange={onAttachEntitlement}
                  emptyLabel="اختر الميزة…"
                  formatOption={(row) => String(row.nameAr ?? row.code ?? '')}
                />
              </div>
              <label>
                <span style={formLabel}>الحد (اختياري)</span>
                <input
                  style={formInput}
                  dir="ltr"
                  type="number"
                  min={1}
                  step="1"
                  value={attachLimit}
                  onChange={(event) => onAttachLimit(event.target.value)}
                />
              </label>
              <SolidBtn disabled={busy || attachEntitlementId.trim() === ''} onClick={onAttach}>
                إرفاق
              </SolidBtn>
            </div>
            <HintText>
              الحد الرقمي اختياري (عدد أو نسبة حسب طبيعة الميزة). تعديل حد قائم يتم بفصل الميزة
              وإرفاقها من جديد بالحد المطلوب — وكل خطوة موثقة في سجل التدقيق.
            </HintText>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function EntitlementRow({
  plan,
  entitlement,
  busy,
  onDetach,
  onUpdateLimit,
}: {
  plan: AdminPlan;
  entitlement: PlanEntitlement;
  busy: boolean;
  onDetach: () => void;
  onUpdateLimit: (entitlement: PlanEntitlement, limitValue: number) => void;
}) {
  const [limitDraft, setLimitDraft] = useState(
    entitlement.limitValue === null ? '' : String(entitlement.limitValue),
  );
  return (
    <tr>
      <td style={td} data-label="الميزة">
        {entitlement.nameAr}
      </td>
      <td style={td} data-label="الرمز">
        <span style={mono}>{entitlement.code}</span>
      </td>
      <td style={td} data-label="الحد">
        <input
          style={{ ...formInput, maxWidth: 120 }}
          dir="ltr"
          type="number"
          min={1}
          step="1"
          placeholder="بلا حد"
          value={limitDraft}
          onChange={(event) => setLimitDraft(event.target.value)}
          aria-label={`حد ${entitlement.nameAr} في ${plan.nameAr}`}
        />
      </td>
      <td style={{ ...td, whiteSpace: 'nowrap' }} data-label="إجراءات">
        <GhostBtn
          disabled={busy || limitDraft.trim() === String(entitlement.limitValue ?? '')}
          onClick={() => {
            const parsed = Number(limitDraft.trim());
            if (Number.isInteger(parsed) && parsed >= 1) onUpdateLimit(entitlement, parsed);
          }}
        >
          تحديث الحد
        </GhostBtn>{' '}
        <GhostBtn danger disabled={busy} onClick={onDetach}>
          فصل
        </GhostBtn>
      </td>
    </tr>
  );
}

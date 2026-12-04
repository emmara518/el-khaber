import { color, radius, spacing, typography } from '@khabir/ui-tokens';

import { ACTIONS_ROLES, KYC_DOCUMENT_TYPE_AR, ROLE_AR } from '../constants';
import { asRecord, formatDateAr, roleCan, statusLabel } from '../helpers';
import { canPreviewKycDocument } from '../kyc-preview';

import { KycDecisionActions } from './actions/kyc-decision-actions';
import { KycDocumentPreviewButton } from './actions/kyc-document-preview-button';
import { DetailLabel, DetailValue } from './detail';

import type { DetailStatus, OnAction } from '../types';

import { GhostBtn, HintText, Panel, SectionTitle, StatusBadge, mono } from '@/components/ui';

function text(value: unknown): string {
  return typeof value === 'string' && value.length > 0 ? value : '—';
}

function formatBytes(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—';
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(value / 1024))} KB`;
}

export function KycDetailPanel({
  detailStatus,
  detail,
  errorAr,
  adminRole,
  onRetry,
  onAction,
}: {
  detailStatus: DetailStatus;
  detail: Record<string, unknown> | null;
  errorAr: string | null;
  adminRole: string;
  onRetry: () => void;
  onAction: OnAction;
}) {
  const applicant = detail !== null ? asRecord(detail.user) : null;
  const documents = Array.isArray(detail?.documents) ? detail.documents : [];
  const status = typeof detail?.status === 'string' ? detail.status : '';
  const canDecide = roleCan(adminRole, ACTIONS_ROLES.kycDecision);
  const previewable = canPreviewKycDocument(status);
  const rejectionReason =
    typeof detail?.rejectionReason === 'string' && detail.rejectionReason.trim().length > 0
      ? detail.rejectionReason.trim()
      : null;

  return (
    <Panel style={{ marginTop: spacing[3] }}>
      <SectionTitle>تفاصيل طلب التوثيق</SectionTitle>
      {detailStatus === 'loading' ? (
        <div aria-busy="true" style={{ display: 'grid', gap: spacing[2] }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton" style={{ width: i % 2 === 0 ? '45%' : '65%' }} />
          ))}
        </div>
      ) : null}
      {detailStatus === 'error' ? (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: spacing[3],
            padding: spacing[3],
            backgroundColor: color.error.soft,
            borderRadius: radius.sm,
            color: color.error.ink,
            fontSize: 13,
          }}
        >
          <span style={{ flex: 1 }}>{errorAr ?? 'تعذر تحميل تفاصيل طلب التوثيق'}</span>
          <GhostBtn onClick={onRetry}>إعادة المحاولة</GhostBtn>
        </div>
      ) : null}
      {detailStatus === 'idle' && detail === null ? (
        <HintText>
          اختر «تفاصيل» من صف طلب لعرض بيانات المتقدم ومستنداته قبل اعتماد التوثيق أو رفضه.
        </HintText>
      ) : null}
      {detail !== null ? (
        <div style={{ display: 'grid', gap: spacing[4] }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(130px, auto) 1fr',
              gap: `8px ${spacing[4]}`,
              fontSize: 13.5,
            }}
          >
            <DetailLabel>مقدم الطلب</DetailLabel>
            <DetailValue mono>{text(applicant?.email)}</DetailValue>
            <DetailLabel>الجوال</DetailLabel>
            <DetailValue mono>{text(applicant?.phone)}</DetailValue>
            <DetailLabel>معرف المستخدم</DetailLabel>
            <DetailValue mono>{text(detail.userId)}</DetailValue>
            <DetailLabel>الدور</DetailLabel>
            <DetailValue>
              {typeof detail.role === 'string' ? (
                <StatusBadge label={ROLE_AR[detail.role] ?? detail.role} />
              ) : (
                '—'
              )}
            </DetailValue>
            <DetailLabel>الحالة</DetailLabel>
            <DetailValue>
              <StatusBadge label={statusLabel(detail.status)} />
            </DetailValue>
            <DetailLabel>رقم النسخة</DetailLabel>
            <DetailValue>
              {typeof detail.version === 'number' ? `نسخة ${detail.version}` : '—'}
            </DetailValue>
            <DetailLabel>تاريخ الإرسال</DetailLabel>
            <DetailValue>{formatDateAr(detail.submittedAt) ?? '—'}</DetailValue>
            <DetailLabel>تاريخ المراجعة</DetailLabel>
            <DetailValue>{formatDateAr(detail.reviewedAt) ?? '—'}</DetailValue>
            <DetailLabel>المراجع</DetailLabel>
            <DetailValue mono>{text(detail.reviewedByAdminId)}</DetailValue>
            <DetailLabel>تاريخ الإنشاء</DetailLabel>
            <DetailValue>{formatDateAr(detail.createdAt) ?? '—'}</DetailValue>
          </div>

          {rejectionReason !== null ? (
            <div
              role="note"
              style={{
                padding: spacing[3],
                backgroundColor: color.error.soft,
                borderRadius: radius.sm,
                fontSize: 13,
                color: color.error.ink,
                lineHeight: 1.8,
              }}
            >
              <strong style={{ fontWeight: Number(typography.weight.semibold) as 600 }}>سبب الرفض: </strong>
              {rejectionReason}
            </div>
          ) : null}

          <div>
            <h3
              style={{
                margin: `0 0 ${spacing[2]}px`,
                fontSize: 14,
                fontWeight: Number(typography.weight.semibold) as 600,
                color: color.text.primary,
              }}
            >
              المستندات ({documents.length})
            </h3>
            {documents.length === 0 ? (
              <HintText>لا توجد مستندات مرفوعة لهذا الطلب بعد.</HintText>
            ) : (
              <div style={{ display: 'grid', gap: spacing[2] }}>
                {documents.map((raw, index) => {
                  const document = asRecord(raw);
                  if (document === null) return null;
                  const documentId = typeof document.id === 'string' ? document.id : '';
                  const type = typeof document.type === 'string' ? document.type : '';
                  const typeAr = KYC_DOCUMENT_TYPE_AR[type] ?? type;
                  const confirmed = typeof document.confirmedAt === 'string';
                  return (
                    <div
                      key={documentId.length > 0 ? documentId : `document-${index}`}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: spacing[3],
                        padding: spacing[3],
                        border: `1px solid ${color.border.default}`,
                        borderRadius: radius.sm,
                        backgroundColor: color.surface.subtle,
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 220 }}>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: Number(typography.weight.medium) as 500,
                            color: color.text.primary,
                          }}
                        >
                          {typeAr}
                        </div>
                        <div style={{ fontSize: 12, color: color.text.secondary, marginTop: 2 }}>
                          <span style={mono}>{text(document.mimeType)}</span>
                          {' · '}
                          {formatBytes(document.byteSize)}
                          {' · '}
                          أُضيف {formatDateAr(document.createdAt) ?? '—'}
                        </div>
                      </div>
                      <StatusBadge label={confirmed ? 'مؤكد' : 'غير مؤكد'} />
                      {confirmed && documentId.length > 0 && previewable ? (
                        <KycDocumentPreviewButton
                          documentId={documentId}
                          documentTypeAr={typeAr}
                        />
                      ) : (
                        <span style={{ fontSize: 12, color: color.text.secondary }}>
                          {confirmed
                            ? 'المعاينة متاحة بعد إرسال الطلب للمراجعة'
                            : 'المعاينة بعد تأكيد الرفع'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {canDecide && typeof detail.id === 'string' ? (
            <div>
              <h3
                style={{
                  margin: `0 0 ${spacing[2]}px`,
                  fontSize: 14,
                  fontWeight: Number(typography.weight.semibold) as 600,
                  color: color.text.primary,
                }}
              >
                قرار المراجعة
              </h3>
              <KycDecisionActions
                submissionId={detail.id}
                status={status}
                onAction={onAction}
              />
            </div>
          ) : (
            <HintText>اتخاذ قرار التوثيق متاح لمدير عام أو مدير العمليات فقط.</HintText>
          )}
        </div>
      ) : null}
    </Panel>
  );
}

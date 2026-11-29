/**
 * KYC status summary card.
 *
 * One state-driven hero: not started / draft / pending / approved /
 * rejected. Colour is never the only signal — every state pairs a tinted
 * surface with an icon, a title, explanatory copy and (where relevant)
 * the server rejection reason.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { StyleSheet, Text, View } from 'react-native';

import {
  KYC_DOCUMENT_COPY,
  kycRoleTitleAr,
  type KycRole,
  type KycStatusSnapshot,
} from './kyc-types';

import type { KycDraftStatus } from './use-kyc-view-model';
import type { BrandAssetName } from '@/ui';

import { formatArNumber } from '@/lib/api-format';
import { ActionButton, BrandImage, Card, Icon } from '@/ui';
import { type } from '@/ui/typography';



type KycUiStatus = 'not_started' | 'draft' | 'pending' | 'approved' | 'rejected';

interface KycStatusCardProps {
  role: KycRole;
  snapshot: KycStatusSnapshot | null;
  draftStatus: KycDraftStatus;
  draftError: string | null;
  onStartDraft: () => void;
}

const TONE: Record<KycUiStatus, { background: string; border: string }> = {
  not_started: { background: color.surface.base, border: color.border.default },
  draft: { background: color.surface.base, border: color.border.default },
  pending: { background: color.brand.goldSoft, border: color.brand.gold },
  approved: { background: color.success.soft, border: color.success.DEFAULT },
  rejected: { background: color.error.soft, border: color.error.DEFAULT },
};

const MEDALLION_ASSET: Partial<Record<KycUiStatus, BrandAssetName>> = {
  pending: 'pending',
  approved: 'verified',
  rejected: 'error',
};

function formatDateAr(iso: string | null): string | null {
  if (iso === null) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('ar-EG', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function percentWidth(value: number): `${number}%` {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return `${clamped}%` as `${number}%`;
}

export function KycStatusCard({
  role,
  snapshot,
  draftStatus,
  draftError,
  onStartDraft,
}: KycStatusCardProps) {
  const submission = snapshot?.submission ?? null;
  const status: KycUiStatus = submission?.status ?? 'not_started';
  const requiredDocuments = snapshot?.requiredDocuments ?? [];
  const requiredCount = requiredDocuments.length;
  const missingCount = snapshot?.missingDocuments.length ?? requiredCount;
  const confirmedCount = Math.max(requiredCount - missingCount, 0);
  const progress = requiredCount === 0 ? 0 : confirmedCount / requiredCount;
  const tone = TONE[status];
  const asset = MEDALLION_ASSET[status];
  const submittedAt = formatDateAr(submission?.submittedAt ?? null);
  const reviewedAt = formatDateAr(submission?.reviewedAt ?? null);
  const creating = draftStatus === 'creating';

  const requiredSummary =
    requiredCount === 0
      ? 'تعذر تحديد المستندات المطلوبة. حدّث الصفحة وحاول مجددًا.'
      : `سنطلب منك: ${requiredDocuments
          .map((documentType) => KYC_DOCUMENT_COPY[documentType].shortLabelAr)
          .join('، ')}.`;

  return (
    <Card background={tone.background} borderColor={tone.border} padded style={styles.card}>
      <View style={styles.header}>
        <View
          style={[
            styles.medallion,
            {
              backgroundColor:
                status === 'not_started' || status === 'draft'
                  ? color.surface.subtle
                  : color.surface.base,
            },
          ]}
        >
          {asset !== undefined ? (
            <BrandImage name={asset} size={44} />
          ) : (
            <Icon name="shield" size={24} color={color.brand.navy} />
          )}
        </View>
        <View style={styles.headerCopy}>
          <Text accessibilityRole="header" style={styles.title}>
            {status === 'not_started'
              ? 'ابدأ التحقق من هويتك'
              : status === 'draft'
                ? 'طلب التحقق قيد الإعداد'
                : status === 'pending'
                  ? 'مستنداتك قيد المراجعة'
                  : status === 'approved'
                    ? 'تم توثيق حسابك'
                    : 'تعذر اعتماد مستنداتك'}
          </Text>
          <Text style={styles.body}>
            {status === 'not_started'
              ? `${requiredSummary} التحقق يرفع ثقة العملاء ويوثّق ${kycRoleTitleAr(role)}.`
              : status === 'draft'
                ? 'أضف المستندات المطلوبة ثم أرسلها للمراجعة. يمكنك استبدال أي مستند قبل الإرسال.'
                : status === 'pending'
                  ? 'استلمنا مستنداتك وستراجعها من فريق العمليات. لا يمكن تعديلها حتى تصدر النتيجة.'
                  : status === 'approved'
                    ? 'اعتمدنا مستنداتك وأصبح حسابك موثقًا. شكرًا لتعاونك.'
                    : 'راجع سبب الرفض أدناه، ثم ابدأ محاولة جديدة بمستندات أوضح.'}
          </Text>
        </View>
      </View>

      {status === 'not_started' || status === 'draft' ? (
        <View style={styles.progressBlock}>
          <View style={styles.progressRow}>
            <Text style={styles.progressLabel}>
              مكتمل {formatArNumber(confirmedCount)} من {formatArNumber(requiredCount)}
            </Text>
            <Text style={styles.progressMeta}>
              {requiredCount === 0
                ? 'بانتظار البيانات'
                : confirmedCount === requiredCount
                  ? 'كل المستندات جاهزة'
                  : 'مستندات مطلوبة'}
            </Text>
          </View>
          <View
            accessibilityRole="progressbar"
            accessibilityLabel={`تم تأكيد ${formatArNumber(confirmedCount)} من ${formatArNumber(requiredCount)} مستندات مطلوبة`}
            accessibilityValue={{ min: 0, max: requiredCount, now: confirmedCount }}
            style={styles.track}
          >
            <View style={[styles.fill, { width: percentWidth(progress * 100) }]} />
          </View>
        </View>
      ) : null}

      {status === 'pending' || status === 'approved' ? (
        <View style={styles.metaBlock}>
          {status === 'pending' && submittedAt !== null ? (
            <View style={styles.metaRow}>
              <Icon name="clock" size={14} color={color.text.secondary} />
              <Text style={styles.metaText}>أُرسل في {submittedAt}</Text>
            </View>
          ) : null}
          {status === 'approved' && reviewedAt !== null ? (
            <View style={styles.metaRow}>
              <Icon name="check-circle" size={14} color={color.success.ink} />
              <Text style={styles.metaText}>اعتُمد في {reviewedAt}</Text>
            </View>
          ) : null}
          <View style={styles.metaRow}>
            <Icon name="layers" size={14} color={color.text.secondary} />
            <Text style={styles.metaText}>
              محاولة التحقق رقم {formatArNumber(submission?.version ?? 1)}
            </Text>
          </View>
        </View>
      ) : null}

      {status === 'rejected' ? (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonLabel}>سبب الرفض</Text>
          <Text style={styles.reasonText}>
            {submission?.rejectionReason !== null && submission?.rejectionReason !== undefined
              ? submission.rejectionReason
              : 'لم يُذكر سبب محدد. ابدأ محاولة جديدة بمستندات أوضح ثم أرسلها للمراجعة.'}
          </Text>
          <Text style={styles.reasonNote}>
            عند بدء المحاولة الجديدة يبدأ طلب فارغ، وسيُطلب رفع المستندات من جديد.
          </Text>
        </View>
      ) : null}

      {draftError !== null ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {draftError}
        </Text>
      ) : null}

      {status === 'not_started' || status === 'rejected' ? (
        <ActionButton
          variant="primary"
          icon={status === 'rejected' ? 'refresh-cw' : 'shield'}
          label={
            draftStatus === 'error'
              ? 'إعادة المحاولة'
              : status === 'rejected'
                ? 'إعادة تقديم المستندات'
                : 'بدء التحقق'
          }
          loading={creating}
          loadingLabel="جارٍ التجهيز"
          onPress={onStartDraft}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing[3] },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  medallion: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flex: 1, gap: spacing[1] },
  title: {
    ...type.h3,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  body: {
    ...type.body,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  progressBlock: { gap: spacing[2] },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing[2],
  },
  progressLabel: {
    ...type.label,
    color: color.brand.navy,
    writingDirection: 'rtl',
  },
  progressMeta: {
    ...type.caption,
    color: color.text.secondary,
    writingDirection: 'rtl',
  },
  track: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: color.border.default,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: color.brand.navy,
  },
  metaBlock: { gap: spacing[1] },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  metaText: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
    flex: 1,
  },
  reasonBox: {
    backgroundColor: color.surface.base,
    borderRadius: radius.md,
    padding: spacing[3],
    gap: spacing[1],
  },
  reasonLabel: {
    ...type.label,
    color: color.error.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  reasonText: {
    ...type.body,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  reasonNote: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  error: {
    ...type.body,
    color: color.error.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
});

/**
 * Shared KYC screen (technician / merchant).
 *
 * Role-aware copy and required-document set come from the server
 * (`requiredDocuments` / `missingDocuments`), so the same screen serves
 * both account types without forking the flow. Loading, error, empty,
 * draft, pending, approved and rejected states are all explicit.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { KycDocumentCard } from './kyc-document-card';
import { KycStatusCard } from './kyc-status-card';
import {
  KYC_DOCUMENT_TYPES,
  kycDocumentTitle,
  type KycDocumentMeta,
  type KycDocumentType,
  type KycRole,
  type KycStatusSnapshot,
} from './kyc-types';
import { useKycViewModel, type KycSubmitStatus } from './use-kyc-view-model';

import type { KycDataSource } from './api-kyc-data-source';

import { useI18n } from '@/i18n/use-i18n';
import { formatArNumber } from '@/lib/api-format';
import {
  ActionButton,
  AppHeader,
  Card,
  Icon,
  ListError,
  ListLoading,
  PageTitle,
  SectionHeading,
  type,
} from '@/ui';
import { FORM_MAX_WIDTH } from '@/ui/layout';


interface KycDocumentRow {
  readonly type: KycDocumentType;
  readonly required: boolean;
  readonly meta: KycDocumentMeta | null;
}

function buildDocumentRows(snapshot: KycStatusSnapshot | null): KycDocumentRow[] {
  if (snapshot === null) return [];
  const documents = snapshot.submission?.documents ?? [];
  const byType = new Map<KycDocumentType, KycDocumentMeta>();
  for (const document of documents) {
    byType.set(document.type, document);
  }
  const rows: KycDocumentRow[] = snapshot.requiredDocuments.map((documentType) => ({
    type: documentType,
    required: true,
    meta: byType.get(documentType) ?? null,
  }));
  // Known documents outside the role's required set are offered as
  // optional extras (the backend accepts and reviews them).
  for (const documentType of KYC_DOCUMENT_TYPES) {
    if (snapshot.requiredDocuments.includes(documentType)) continue;
    rows.push({
      type: documentType,
      required: false,
      meta: byType.get(documentType) ?? null,
    });
  }
  return rows;
}

export default function KycScreen({
  role,
  source,
}: {
  role: KycRole;
  /** Optional data source for tests; production uses the API adapter. */
  source?: KycDataSource;
}) {
  const vm = useKycViewModel(source);
  const { t } = useI18n();
  const router = useRouter();
  const submission = vm.snapshot?.submission ?? null;
  const rows = useMemo(() => buildDocumentRows(vm.snapshot), [vm.snapshot]);
  const requiredCount = vm.snapshot?.requiredDocuments.length ?? 0;
  const missing = vm.snapshot?.missingDocuments ?? [];
  const confirmedRequired = Math.max(requiredCount - missing.length, 0);
  const rejected = submission?.status === 'rejected';
  const visibleRows = rejected ? [] : rows;
  const requirementsReady = requiredCount > 0;

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(role === 'technician' ? '/(technician)/settings' : '/(merchant)/settings');
  };

  const documentsBody = rejected
    ? 'ابدأ محاولة جديدة لرفع المستندات.'
    : requiredCount === 0
      ? 'بانتظار تحميل متطلبات المستندات.'
      : `${formatArNumber(confirmedRequired)} من ${formatArNumber(requiredCount)} مستندات مطلوبة مؤكدة`;

  return (
    <View style={styles.root}>
      <AppHeader
        onPressBack={goBack}
        onPressNotifications={() => router.push(`/(${role})/notifications`)}
        onPressAvatar={() => router.push(`/(${role})/profile`)}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {vm.loadStatus === 'loading' ? <ListLoading label={t('state.loading')} /> : null}

        {vm.loadStatus === 'error' ? (
          <ListError
            title="تعذر تحميل التحقق"
            message={vm.loadError?.message ?? ''}
            retryLabel={t('state.retry')}
            onRetry={vm.reload}
          />
        ) : null}

        {vm.loadStatus === 'loaded' ? (
          <View style={styles.stack}>
            <PageTitle
              eyebrow="التحقق من الهوية"
              title={role === 'technician' ? 'توثيق حساب الفني' : 'توثيق حساب المتجر'}
              body="ارفع مستندات واضحة لإتمام التحقق. تراجع المستندات من فريق العمليات قبل الاعتماد."
            />

            {vm.submitStatus === 'success' ? (
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={styles.successBanner}
              >
                <Icon name="check-circle" size={18} color={color.success.ink} />
                <Text style={styles.successText}>
                  تم إرسال مستنداتك للمراجعة. ستصلك النتيجة في الإشعارات.
                </Text>
              </View>
            ) : null}

            <KycStatusCard
              role={role}
              snapshot={vm.snapshot}
              draftStatus={vm.draftStatus}
              draftError={vm.draftError}
              onStartDraft={vm.startDraft}
            />

            {visibleRows.length > 0 ? (
              <View style={styles.section}>
                <SectionHeading title="المستندات" body={documentsBody} />
                <View style={styles.cards}>
                  {visibleRows.map((row) => (
                    <KycDocumentCard
                      key={row.type}
                      type={row.type}
                      required={row.required}
                      meta={row.meta}
                      ui={vm.docs[row.type]}
                      editable={vm.editable}
                      disabled={vm.busy}
                      onPick={vm.pickDocument}
                      onUpload={vm.uploadDocument}
                      onClear={vm.clearPicked}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {submission?.status === 'draft' ? (
              <SubmitCard
                missing={missing}
                requirementsReady={requirementsReady}
                pendingUploads={vm.pendingUploads}
                submitStatus={vm.submitStatus}
                submitError={vm.submitError}
                onSubmit={vm.submit}
              />
            ) : null}

            {submission?.status === 'pending' ? (
              <Card background={color.surface.base} padded style={styles.noteCard}>
                <Icon name="bell" size={18} color={color.text.secondary} />
                <Text style={styles.noteText}>
                  ستصلك نتيجة المراجعة في الإشعارات، ويمكنك متابعة الحالة من هذه الشاشة.
                </Text>
              </Card>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function SubmitCard({
  missing,
  requirementsReady,
  pendingUploads,
  submitStatus,
  submitError,
  onSubmit,
}: {
  missing: ReadonlyArray<KycDocumentType>;
  requirementsReady: boolean;
  pendingUploads: boolean;
  submitStatus: KycSubmitStatus;
  submitError: string | null;
  onSubmit: () => void;
}) {
  const missingLabels = missing.map((documentType) => kycDocumentTitle(documentType)).join('، ');
  return (
    <Card background={color.surface.base} padded style={styles.submitCard}>
      <Text accessibilityRole="header" style={styles.submitTitle}>
        إرسال للمراجعة
      </Text>
      <Text style={styles.submitBody}>
        {!requirementsReady
          ? 'تعذر تحميل متطلبات المستندات. حدّث الصفحة وحاول مجددًا.'
          : missing.length === 0
            ? 'جميع المستندات المطلوبة مؤكدة. أرسل الطلب الآن ليراجعه فريق العمليات.'
            : `أكمل رفع المستندات التالية أولًا: ${missingLabels}.`}
      </Text>
      {pendingUploads ? (
        <Text style={styles.noteText}>
          هناك صورة لم تُرفع بعد. أكمل رفعها أو غيّرها قبل الإرسال.
        </Text>
      ) : null}
      {submitError !== null ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {submitError}
        </Text>
      ) : null}
      <ActionButton
        label={submitStatus === 'error' ? 'إعادة الإرسال' : 'إرسال للتحقق'}
        loadingLabel="جارٍ إرسال المستندات"
        icon="send"
        loading={submitStatus === 'submitting'}
        disabled={!requirementsReady || missing.length > 0 || pendingUploads}
        onPress={onSubmit}
      />
      <Text style={styles.disclaimer}>
        بعد الإرسال لا يمكن تعديل المستندات حتى تصدر نتيجة المراجعة.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.surface.subtle },
  content: {
    width: '100%',
    maxWidth: FORM_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing[5],
    paddingTop: spacing[4],
    paddingBottom: spacing[8],
  },
  stack: { gap: spacing[4] },
  section: { gap: spacing[3] },
  cards: { gap: spacing[3] },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    backgroundColor: color.success.soft,
    borderWidth: 1,
    borderColor: color.success.DEFAULT,
    borderRadius: radius.md,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  successText: {
    ...type.body,
    color: color.success.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
    flex: 1,
  },
  noteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    borderColor: color.border.default,
  },
  noteText: {
    ...type.body,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
    flex: 1,
  },
  submitCard: { gap: spacing[2] },
  submitTitle: {
    ...type.h3,
    color: color.brand.navy,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  submitBody: {
    ...type.body,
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
  disclaimer: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: spacing[1],
  },
});

import { color, spacing } from '@khabir/ui-tokens';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ChatDialog } from '../chat/chat-dialog';
import { RatingForm } from '../rating/rating-form';

import { nextStepTitle, type OrderDataSource, type OrderDetail } from './order-detail-types';
import { orderReferenceLabel } from './order-reference';
import { OrderTimeline } from './order-timeline';
import { canCancelOrder, canChatWithOrder, canRateOrder, TRACKING_SCENES } from './tracking-scenes';
import { useOrderViewModel } from './use-order-view-model';

import type { ChatDataSource } from '../chat/chat-types';
import type { RatingDataSource } from '../rating/rating-types';

import { useI18n } from '@/i18n/use-i18n';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';
import { ListEmpty, ListError, ListLoading } from '@/ui';
import { Avatar, Icon, StatusBadge, statusBrandAsset, type } from '@/ui';
import { SceneAction, SceneHero, SceneSection } from '@/ui/cinematic';

export default function OrderTrackingScreen({
  requestId,
  orderSource,
  chatSource,
  ratingSource,
}: {
  requestId: string;
  orderSource?: OrderDataSource;
  chatSource?: ChatDataSource;
  ratingSource?: RatingDataSource;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const { status, data, error, retry, cancelStatus, cancelError, cancel } = useOrderViewModel(
    requestId,
    orderSource,
  );
  useRefreshOnFocus(retry);
  const [chatOpen, setChatOpen] = useState(false);
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={status === 'loading'} onRefresh={retry} />}
    >
      {status === 'loading' ? <ListLoading label={t('state.loading')} /> : null}
      {status === 'error' ? (
        <ListError
          title={t('tracking.error.title')}
          message={error?.message ?? ''}
          retryLabel={t('state.retry')}
          onRetry={retry}
        />
      ) : null}
      {status === 'missing' ? (
        <ListEmpty
          icon="clipboard"
          iconLabel="طلب غير موجود"
          title={t('tracking.missing.title')}
          body={t('tracking.missing.body')}
          actionLabel={t('tracking.missing.action')}
          onAction={() => router.replace('/(customer)/requests')}
        />
      ) : null}
      {status === 'loaded' && data !== null ? (
        <TrackingBody
          detail={data}
          chatOpen={chatOpen}
          onOpenChat={() => setChatOpen(true)}
          onCloseChat={() => setChatOpen(false)}
          chatSource={chatSource}
          ratingSource={ratingSource}
          onRefresh={retry}
          onBackToRequests={() => router.replace('/(customer)/requests')}
          cancelStatus={cancelStatus}
          cancelError={cancelError}
          onCancel={cancel}
        />
      ) : null}
    </ScrollView>
  );
}

function TrackingBody({
  detail,
  chatOpen,
  onOpenChat,
  onCloseChat,
  chatSource,
  ratingSource,
  onRefresh,
  onBackToRequests,
  cancelStatus,
  cancelError,
  onCancel,
}: {
  detail: OrderDetail;
  chatOpen: boolean;
  onOpenChat: () => void;
  onCloseChat: () => void;
  chatSource?: ChatDataSource;
  ratingSource?: RatingDataSource;
  onRefresh: () => void;
  onBackToRequests: () => void;
  cancelStatus: 'idle' | 'submitting' | 'success' | 'error';
  cancelError: string | null;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const scene = TRACKING_SCENES[detail.status];
  const chattable = canChatWithOrder(detail.status, detail.technicianId);
  const rateable = canRateOrder(detail.status, detail.technicianId);
  const cancelable = canCancelOrder(detail.status);
  const nextStep = nextStepTitle(detail.status);
  return (
    <>
      {/* 1) Current status — compact hero, no oversized banner on mobile. */}
      <SceneHero
        key={detail.status}
        compact
        asset={scene.asset}
        eyebrow="متابعة الخدمة · آخر حالة مسجلة"
        title={scene.title}
        body={scene.body}
      >
        <View style={styles.heroMeta}>
          <StatusBadge
            status={detail.status}
            label={detail.statusLabelAr}
            icon={statusBrandAsset(detail.status)}
          />
          <Text selectable style={styles.reference}>
            {orderReferenceLabel(detail.requestId)}
          </Text>
        </View>
      </SceneHero>

      {/* 2) Technician — immediately after the status it belongs to. */}
      <View style={styles.sections}>
        <SceneSection eyebrow={detail.applianceAr} title={detail.taskAr}>
          {detail.locationAr.trim().length > 0 ? (
            <View style={styles.metaRow}>
              <Icon name="map-pin" size={15} color={color.text.secondary} accessible={false} />
              <Text style={styles.detail}>{detail.locationAr}</Text>
            </View>
          ) : null}
          {detail.appointmentAr !== null ? (
            <Text style={styles.detail}>
              {t('tracking.appointment')}: {detail.appointmentAr}
            </Text>
          ) : null}
          {detail.technicianId !== null ? (
            <View style={styles.identity}>
              <Avatar
                initials={detail.technicianInitialsAr}
                size={52}
                accessibilityLabel={detail.technicianNameAr}
              />
              <View style={styles.identityCopy}>
                <Text style={styles.label}>{t('tracking.technician')}</Text>
                <Text style={styles.name}>{detail.technicianNameAr}</Text>
              </View>
            </View>
          ) : (
            <View style={styles.identity}>
              <Avatar initials="؟" size={52} accessibilityLabel={t('tracking.unassigned')} />
              <View style={styles.identityCopy}>
                <Text style={styles.label}>{t('tracking.technician')}</Text>
                <Text style={styles.name}>{t('tracking.unassigned')}</Text>
              </View>
            </View>
          )}
        </SceneSection>

        {/* 3) Photos — customer-submitted evidence, only when present. */}
        {detail.photos.length > 0 || detail.photosUnavailable ? (
          <SceneSection title={t('tracking.photos.title')}>
            {detail.photosUnavailable ? (
              <Text style={styles.label}>{t('tracking.photos.unavailable')}</Text>
            ) : (
              <View style={styles.photosRow}>
                {detail.photos.map((photo) =>
                  photo.url !== null ? (
                    <Image
                      key={photo.id}
                      source={{ uri: photo.url }}
                      style={styles.photoTile}
                      resizeMode="cover"
                      accessibilityLabel={t('tracking.photos.alt')}
                    />
                  ) : (
                    <View key={photo.id} style={[styles.photoTile, styles.photoFallback]}>
                      <Icon
                        name="image"
                        size={22}
                        color={color.text.secondary}
                        accessible={false}
                      />
                    </View>
                  ),
                )}
              </View>
            )}
          </SceneSection>
        ) : null}

        {/* 4) Timeline — the recorded history (distinct function from the hero). */}
        <SceneSection title={t('tracking.timeline')}>
          <OrderTimeline steps={detail.timeline} />
          <Text style={styles.label}>{t('tracking.timelineNote')}</Text>
        </SceneSection>

        {rateable && detail.technicianId !== null ? (
          <SceneSection
            asset="tracking_success"
            title={t('tracking.rate.title')}
            body={t('tracking.rate.body')}
          >
            <RatingForm
              requestId={detail.requestId}
              technicianId={detail.technicianId}
              technicianNameAr={detail.technicianNameAr}
              source={ratingSource}
            />
          </SceneSection>
        ) : null}

        {/* 5) Next action — one primary action, then secondary utilities. */}
        {nextStep !== null ? (
          <SceneSection title={t('tracking.next.title')} body={nextStep}>
            {chattable ? (
              <SceneAction
                label={
                  detail.status === 'rejected'
                    ? 'عرض المحادثة السابقة'
                    : `تواصل مع ${detail.technicianNameAr}`
                }
                onPress={onOpenChat}
              />
            ) : null}
            {!chattable ? (
              <SceneAction
                variant="secondary"
                icon="arrow-right"
                label={t('tracking.backToRequests')}
                onPress={onBackToRequests}
              />
            ) : null}
          </SceneSection>
        ) : (
          <SceneAction
            variant="secondary"
            icon="arrow-right"
            label={t('tracking.backToRequests')}
            onPress={onBackToRequests}
          />
        )}

        {cancelable ? (
          <SceneSection title={t('tracking.cancel.title')} body={t('tracking.cancel.body')}>
            {confirmCancel ? (
              <>
                <SceneAction
                  label={t('tracking.cancel.confirm')}
                  icon="x"
                  loading={cancelStatus === 'submitting'}
                  onPress={onCancel}
                />
                <SceneAction
                  variant="secondary"
                  label={t('tracking.cancel.keep')}
                  icon={null}
                  disabled={cancelStatus === 'submitting'}
                  onPress={() => setConfirmCancel(false)}
                />
              </>
            ) : (
              <SceneAction
                variant="secondary"
                label={t('tracking.cancel.action')}
                icon="x"
                onPress={() => setConfirmCancel(true)}
              />
            )}
            {cancelStatus === 'error' ? (
              <Text accessibilityRole="alert" style={styles.cancelError}>
                {cancelError ?? t('tracking.cancel.error')}
              </Text>
            ) : null}
          </SceneSection>
        ) : null}

        <SceneAction
          variant="secondary"
          icon="clock"
          label={t('tracking.refresh')}
          onPress={onRefresh}
        />
      </View>
      {chattable ? (
        <ChatDialog
          visible={chatOpen}
          onClose={onCloseChat}
          conversationId={`req-chat-${detail.requestId}`}
          technicianNameAr={detail.technicianNameAr}
          serviceTitle={detail.taskAr}
          source={chatSource}
          readOnly={detail.status === 'rejected'}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing[6], paddingBottom: spacing[8] },
  sections: { paddingHorizontal: spacing[5], gap: spacing[3] },
  heroMeta: { gap: spacing[2], marginTop: spacing[2], alignItems: 'flex-start' },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1] + 2,
    marginBottom: spacing[1],
  },
  reference: {
    ...type.caption,
    color: color.brand.goldSoft,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[3],
  },
  identityCopy: { flex: 1, gap: spacing[1] },
  name: { ...type.h3, color: color.brand.navy, textAlign: 'right', writingDirection: 'rtl' },
  label: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  detail: {
    ...type.body,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
    flexShrink: 1,
  },
  photosRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[1] },
  photoTile: { width: 76, height: 76, borderRadius: 14, backgroundColor: color.surface.subtle },
  photoFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: color.border.default,
  },
  cancelError: {
    ...type.caption,
    color: color.error.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
    marginTop: spacing[2],
  },
});

/**
 * Technician Profile screen (Batch C) — trust-first, cohesive narrative.
 *
 * Real identity (avatar, name, verification, rating, availability)
 * stays visually separate from the illustrative scene art. The page
 * reads as one narrative: identity → about → services → reviews →
 * location → request CTA. Context (appliance/symptom) survives via
 * route params; the request handoff destination is unchanged.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { toUserError } from '../../../lib/api-error';
import { useSafeBack } from '../components/use-safe-back';

import { ApiTechnicianDataSource } from './api-technician-data-source';
import { FavoriteTechnicianToggle } from './favorite-technician-toggle';
import { VerificationBadge } from './components/verification-badge';
import { buildServiceRequestHandoff, type Technician } from './technician-types';

import type { ApplianceSlug } from '../home/data/customer-home-types';

import { useI18n } from '@/i18n/use-i18n';
import { joinNonEmpty } from '@/lib/api-format';
import { ListEmpty, ListError, ListLoading } from '@/ui';
import { Avatar, Icon, RatingStars, type } from '@/ui';
import { SceneAction, SceneHero, SceneSection } from '@/ui/cinematic';

export default function TechnicianProfileScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; appliance?: string; symptomId?: string }>();
  const id = typeof params.id === 'string' ? params.id : '';
  const appliance =
    params.appliance === 'washing_machine' ||
    params.appliance === 'refrigerator' ||
    params.appliance === 'air_conditioner'
      ? (params.appliance as ApplianceSlug)
      : undefined;
  const symptomId =
    typeof params.symptomId === 'string' && params.symptomId.length > 0
      ? params.symptomId
      : undefined;

  // WP-Discovery: direct detail read — the profile never depends on the
  // list window (a filtered list may not contain this technician).
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [technician, setTechnician] = useState<Technician | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setError(null);
    new ApiTechnicianDataSource()
      .getTechnicianDetail({ id })
      .then((profile) => {
        if (cancelled) return;
        setTechnician(profile);
        setStatus('loaded');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(toUserError(err, 'تعذّر تحميل بيانات الفني. حاول مرة أخرى.'));
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [id, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const safeBack = useSafeBack('/(customer)/find-technician');

  return (
    <SafeAreaView edges={['top']} style={styles.root}>
      {status === 'loading' ? <ListLoading label={t('state.loading')} /> : null}
      {status === 'error' ? (
        <ListError
          title={t('discovery.error.title')}
          message={error?.message ?? ''}
          retryLabel={t('state.retry')}
          onRetry={retry}
        />
      ) : null}
      {status === 'loaded' ? (
        technician === null ? (
          <ListEmpty
            brandAsset="no-results"
            icon="user"
            iconLabel="فني غير موجود"
            title={t('discovery.profile.missing')}
            body={t('discovery.profile.missingBody')}
            actionLabel={t('fault.back')}
            onAction={safeBack}
          />
        ) : (
          <ProfileBody
            technician={technician}
            onRequestService={() =>
              router.push(
                buildServiceRequestHandoff({
                  technicianId: technician.id,
                  applianceSlug: appliance,
                  symptomId,
                }),
              )
            }
            onBack={safeBack}
          />
        )
      ) : null}
    </SafeAreaView>
  );
}

function ProfileBody({
  technician,
  onRequestService,
  onBack,
}: {
  technician: Technician;
  onRequestService: () => void;
  onBack: () => void;
}) {
  const { t } = useI18n();
  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <SceneHero
        eyebrow={technician.specialtiesAr.join(' · ')}
        title={technician.nameAr}
        body={joinNonEmpty([technician.experienceAr, technician.availabilityLabelAr])}
        action={
          <SceneAction
            label={t('discovery.profile.requestService')}
            accessibilityLabel={`اطلب خدمة من ${technician.nameAr}`}
            onPress={onRequestService}
          />
        }
        compact
      >
        <View style={styles.identity}>
          <Avatar
            initials={technician.initialsAr}
            imageUrl={technician.avatarUrl}
            size={72}
            background={color.brand.gold}
            foreground={color.brand.navy}
            statusDot
            statusColor={technician.available ? color.success.DEFAULT : color.text.secondary}
            accessibilityLabel={`${technician.nameAr}${technician.available ? '، متاح' : '، مشغول حاليًا'}`}
          />
          <View style={styles.identityCopy}>
            <VerificationBadge verified={technician.verified} />
            <RatingStars rating={technician.rating} reviewCount={technician.reviewCount} onDark />
          </View>
          {/* المفضلة (docs/04_UI_UX.md §10): save this technician for
              quick access; optimistic with honest rollback. */}
          <View style={styles.identityAction}>
            <FavoriteTechnicianToggle technicianId={technician.id} />
          </View>
        </View>
      </SceneHero>
      <View style={styles.editorial}>
        <SceneSection
          title={t('discovery.profile.about')}
          brandAsset="certified-technician"
        >
          <Text style={styles.body}>{technician.aboutAr}</Text>
        </SceneSection>
        <SceneSection
          title={t('discovery.profile.services')}
          eyebrow="ما يمكنه تقديمه"
          body="الخدمات مدرجة كما يقدمها الفني."
        >
          <View style={styles.services}>
            {technician.servicesAr.map((service) => (
              <View key={service} style={styles.serviceTag} accessibilityLabel={`خدمة: ${service}`}>
                <Text style={styles.serviceText}>{service}</Text>
              </View>
            ))}
          </View>
        </SceneSection>
        <SceneSection
          title={t('discovery.profile.reviews')}
          eyebrow="تجارب حقيقية"
          brandAsset="top-rated"
        >
          {technician.reviews.length === 0 ? (
            <Text style={styles.body}>{t('discovery.profile.noReviews')}</Text>
          ) : (
            <View style={styles.reviews}>
              {technician.reviews.map((review) => (
                <View key={review.id} style={styles.review}>
                  <View style={styles.reviewTop}>
                    <Text style={styles.reviewAuthor}>{review.authorAr}</Text>
                    <Text style={styles.reviewDate}>{review.dateAr}</Text>
                  </View>
                  <RatingStars rating={review.rating} reviewCount={0} size="sm" showCount={false} />
                  <Text style={styles.body}>{review.textAr}</Text>
                  {review.problemResolved === true ? (
                    <View style={styles.resolvedRow} accessibilityLabel="تم حل المشكلة">
                      <Icon name="check" size={14} color={color.success.ink} accessibilityLabel="" />
                      <Text style={styles.resolvedText}>تم حل المشكلة</Text>
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </SceneSection>
        <SceneSection title={t('discovery.profile.areas')} eyebrow="أين يعمل">
          <View style={styles.areaRow}>
            <Icon
              name="map-pin"
              size={16}
              color={color.text.secondary}
              accessibilityLabel="مناطق الخدمة"
            />
            <Text style={styles.body}>
              {technician.areasAr.length > 0 ? technician.areasAr.join('، ') : '—'}
            </Text>
          </View>
        </SceneSection>
        <SceneSection
          title="تعامل بثقة"
          eyebrow="حلوانفية أولاً"
          brandAsset="verified"
          body="بيانات الملف والتقييمات من سجل المنصة كما هي. راجع التخصص ومناطق الخدمة وتقييمات العملاء قبل تأكيد الطلب."
        />
        <View style={styles.ctaFooter}>
          <SceneAction label={t('fault.back')} variant="secondary" onPress={onBack} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.brand.navy,  },
  content: { flexGrow: 1, backgroundColor: color.surface.subtle, paddingBottom: spacing[8] },
  editorial: { paddingHorizontal: spacing[5], paddingTop: spacing[4] },
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginTop: spacing[2] },
  identityCopy: { gap: spacing[2], flex: 1, minWidth: 0 },
  identityAction: { alignSelf: 'flex-start' },
  body: { ...type.body, color: color.text.primary, textAlign: 'right', writingDirection: 'rtl' },
  services: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  serviceTag: {
    backgroundColor: color.brand.goldSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
    minHeight: 44,
    justifyContent: 'center',
  },
  serviceText: {
    ...type.bodyMedium,
    color: color.brand.navy,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  reviews: { gap: spacing[3] },
  review: {
    borderWidth: 1,
    borderColor: color.border.default,
    borderRadius: radius.lg,
    backgroundColor: color.surface.base,
    padding: spacing[4],
    gap: spacing[2],
  },
  reviewTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reviewAuthor: {
    ...type.cardTitle,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  reviewDate: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  resolvedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  resolvedText: { ...type.caption, color: color.success.ink },
  areaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  ctaFooter: { gap: spacing[3], marginTop: spacing[5] },
});

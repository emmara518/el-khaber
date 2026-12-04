import { color, radius, spacing } from '@khabir/ui-tokens';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiFaultGuideDataSource } from '../fault-guide/api-fault-guide-data-source';

import { DiscoveryEmptyState } from './components/discovery-empty-state';
import { TechnicianResultCard } from './components/technician-result-card';
import { getTechnicianMatchReasons } from './discovery-match';
import {
  ACTIVE_APPLIANCE_FILTERS,
  activeFilterCount,
  buildTechnicianListQuery,
  EMPTY_TECHNICIAN_FILTERS,
  RATING_OPTIONS,
  removeTechnicianFilter,
  resolveDiscoveryEmptyKind,
  resolveSearchContext,
  type TechnicianFilterKey,
  type TechnicianSearchFilters,
} from './technician-types';
import { useTechniciansViewModel } from './use-technicians-view-model';

import type { FaultGuideData } from '../fault-guide/fault-guide-types';
import type { ServiceDto } from '@khabir/shared-types';

import { useI18n } from '@/i18n/use-i18n';
import { formatArNumber } from '@/lib/api-format';
import { categoryIdBySlug, getCatalogServices } from '@/lib/catalog-reference';
import { SERVICE_AREA_OPTIONS } from '@/lib/service-areas';
import { Card, Chip, ListError, ListLoading, PageTitle, type } from '@/ui';
import { applianceBrandAsset, SceneAction, SceneObject, SceneSection } from '@/ui/cinematic';
import { Icon } from '@/ui/icon';

/**
 * Technician search (WP-Discovery): every filter is a server criterion.
 * The screen resolves UI selections to catalog ids (appliance slug →
 * category UUID, specialty chip → service UUID, symptom → fault UUID),
 * debounces free text, and renders the API result as returned — no
 * client-side re-filtering that could hide valid matches.
 */
export default function TechnicianSearchScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ symptomId?: string }>();
  const symptomId = typeof params.symptomId === 'string' ? params.symptomId : '';
  const scrollRef = useRef<ScrollView>(null);
  const searchRef = useRef<TextInput>(null);
  const searchOffset = useRef(0);
  const editorialOffset = useRef(0);
  const [guide, setGuide] = useState<FaultGuideData | null>(null);
  const [filters, setFilters] = useState<TechnicianSearchFilters>(EMPTY_TECHNICIAN_FILTERS);
  const [draft, setDraft] = useState<TechnicianSearchFilters>(EMPTY_TECHNICIAN_FILTERS);
  const [panelOpen, setPanelOpen] = useState(false);
  const [contextApplied, setContextApplied] = useState(false);
  const [faultId, setFaultId] = useState<string | null>(null);
  const [catalogServices, setCatalogServices] = useState<ReadonlyArray<ServiceDto>>([]);
  const [applianceCategoryId, setApplianceCategoryId] = useState<string | null>(null);

  useEffect(() => {
    if (symptomId.length === 0) return;
    let cancelled = false;
    new ApiFaultGuideDataSource()
      .getGuide({ role: 'customer' })
      .then((loadedGuide) => {
        if (!cancelled) setGuide(loadedGuide);
      })
      // Supporting context only (prefilters the appliance/fault + shows
      // a banner). A failure degrades truthfully to "no context" — the
      // technician discovery list below has its own explicit
      // loading/error state.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [symptomId]);

  // Catalog services feed the specialty chips (id + name, no invention).
  useEffect(() => {
    let cancelled = false;
    getCatalogServices()
      .then((services) => {
        if (!cancelled) setCatalogServices(services);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Selected appliance slug → catalog category UUID (null when unknown).
  useEffect(() => {
    if (filters.appliance === null) {
      setApplianceCategoryId(null);
      return;
    }
    let cancelled = false;
    categoryIdBySlug(filters.appliance)
      .then((id) => {
        if (!cancelled) setApplianceCategoryId(id);
      })
      .catch(() => {
        if (!cancelled) setApplianceCategoryId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [filters.appliance]);

  const context = useMemo(
    () => (guide !== null ? resolveSearchContext(guide, symptomId) : null),
    [guide, symptomId],
  );

  useEffect(() => {
    if (context !== null && !contextApplied) {
      setContextApplied(true);
      setFilters((current) => ({ ...current, appliance: context.applianceSlug }));
      setDraft((current) => ({ ...current, appliance: context.applianceSlug }));
      // The guide symptom is a real fault UUID in production (synthetic
      // in fixtures) — sent as `fault_id` only when UUID-shaped.
      setFaultId(context.faultId);
    }
  }, [context, contextApplied]);

  // Debounced free text: live typing must not storm the API.
  const [debouncedQuery, setDebouncedQuery] = useState(filters.query);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(filters.query), 400);
    return () => clearTimeout(timer);
  }, [filters.query]);

  const { status, data, retry } = useTechniciansViewModel(
    buildTechnicianListQuery({
      query: debouncedQuery,
      applianceCategoryId,
      serviceId: filters.serviceId,
      faultId,
      minRating: filters.minRating,
      area: filters.area,
      availableOnly: filters.availableOnly,
    }),
  );
  // WP-Discovery: the server is the source of truth — results render as
  // returned, never re-filtered client-side.
  const results = data ?? [];
  const specialtyOptions = useMemo(() => {
    const scoped =
      applianceCategoryId !== null
        ? catalogServices.filter((s) => s.applianceCategoryId === applianceCategoryId)
        : catalogServices;
    const seen = new Set<string>();
    return scoped.filter((s) => {
      if (seen.has(s.nameAr)) return false;
      seen.add(s.nameAr);
      return true;
    });
  }, [catalogServices, applianceCategoryId]);
  const activeCount = activeFilterCount(filters);
  const selectedApplianceLabel = ACTIVE_APPLIANCE_FILTERS.find(
    (option) => option.value === filters.appliance,
  )?.labelAr;
  const applianceLabel =
    filters.appliance === null
      ? 'جهازك'
      : context !== null &&
          context.applianceSlug === filters.appliance &&
          context.applianceTitleAr.length > 0
        ? context.applianceTitleAr
        : (selectedApplianceLabel ?? 'جهازك');
  const selectedSpecialtyName =
    specialtyOptions.find((s) => s.id === filters.serviceId)?.nameAr ?? filters.specialty;
  const activeSummary = [
    filters.query.trim().length > 0 ? `البحث: ${filters.query.trim()}` : null,
    filters.appliance !== null ? applianceLabel : null,
    selectedSpecialtyName,
    filters.area,
    filters.minRating !== null ? `التقييم: ${filters.minRating} فأعلى` : null,
    filters.availableOnly ? 'المتاحون فقط' : null,
  ].filter((label): label is string => label !== null);
  // Approved Batch-A rule: active filters mean "filtered empty", otherwise
  // an empty list means the catalogue itself is empty. No extra request.
  const emptyKind = resolveDiscoveryEmptyKind(activeCount > 0);
  const activeFilterChips: Array<{ key: TechnicianFilterKey; labelAr: string }> = [];
  if (filters.query.trim().length > 0) {
    activeFilterChips.push({ key: 'query', labelAr: `البحث: ${filters.query.trim()}` });
  }
  if (filters.appliance !== null) {
    activeFilterChips.push({ key: 'appliance', labelAr: applianceLabel });
  }
  if (selectedSpecialtyName !== null) {
    activeFilterChips.push({ key: 'serviceId', labelAr: selectedSpecialtyName });
  }
  if (filters.area !== null) {
    activeFilterChips.push({ key: 'area', labelAr: filters.area });
  }
  if (filters.minRating !== null) {
    activeFilterChips.push({ key: 'minRating', labelAr: `التقييم: ${filters.minRating} فأعلى` });
  }
  if (filters.availableOnly) {
    activeFilterChips.push({ key: 'availableOnly', labelAr: 'المتاحون فقط' });
  }

  function selectAppliance(value: TechnicianSearchFilters['appliance']) {
    // A new appliance resets the service selection (services are scoped
    // per appliance server-side) and drops a stale fault context.
    setFilters((current) => ({
      ...current,
      appliance: value,
      specialty: null,
      serviceId: null,
    }));
    setDraft((current) => ({
      ...current,
      appliance: value,
      specialty: null,
      serviceId: null,
    }));
    if (context === null || value !== context.applianceSlug) {
      setFaultId(null);
    }
  }

  function clearAll() {
    Keyboard.dismiss();
    setFilters(EMPTY_TECHNICIAN_FILTERS);
    setDraft(EMPTY_TECHNICIAN_FILTERS);
    setFaultId(null);
    setPanelOpen(false);
  }

  function removeFilter(key: TechnicianFilterKey) {
    setFilters((current) => removeTechnicianFilter(current, key));
    setDraft((current) => removeTechnicianFilter(current, key));
    if (key === 'appliance') {
      setFaultId(null);
    }
  }

  function editSearch() {
    Keyboard.dismiss();
    scrollRef.current?.scrollTo({ y: searchOffset.current, animated: true });
    // Web can drop focus while the scroll animation is still running;
    // native focus is immediate. The scroll itself always works.
    setTimeout(() => searchRef.current?.focus(), 500);
  }

  return (
    <View style={styles.root}>
      <View style={[styles.navigation, { paddingTop: insets.top + spacing[2] }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="رجوع"
          onPress={() => {
            Keyboard.dismiss();
            if (router.canGoBack()) router.back();
            else router.replace('/(customer)');
          }}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Icon name="arrow-right" size={24} color={color.surface.base} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.navigationTitle}>
          {t('discovery.title')}
        </Text>
        <Icon name="search" size={22} color={color.brand.gold} />
      </View>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.heroHeader}>
          <PageTitle
            eyebrow="دليل الفنيين"
            title="اختر من يعتني بجهازك"
            body={`ابحث عن خدمة ${applianceLabel}، وقارن التخصصات ومناطق الخدمة قبل اختيار الفني.`}
          />
        </View>
        <View
          style={styles.editorial}
          onLayout={(event) => {
            editorialOffset.current = event.nativeEvent.layout.y;
          }}
        >
          {context !== null && filters.appliance === context.applianceSlug ? (
            <View style={styles.context}>
              <Icon name="info" size={18} color={color.brand.navy} />
              <Text style={styles.contextText}>بحث من دليل الأعطال: {context.symptomTitleAr}</Text>
            </View>
          ) : null}
          <View
            style={styles.searchSection}
            onLayout={(event) => {
              searchOffset.current = event.nativeEvent.layout.y;
            }}
          >
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              ابحث حسب احتياجك
            </Text>
            <View style={styles.searchRow}>
              <Icon name="search" size={20} color={color.text.secondary} />
              <TextInput
                ref={searchRef}
                accessibilityLabel="ابحث باسم الفني أو التخصص أو الخدمة"
                placeholder="اسم الفني أو التخصص أو الخدمة"
                placeholderTextColor={color.text.secondary}
                value={filters.query}
                onChangeText={(query) => setFilters((current) => ({ ...current, query }))}
                style={styles.search}
                textAlign="right"
                returnKeyType="search"
                onSubmitEditing={() => Keyboard.dismiss()}
              />
              {filters.query.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="مسح نص البحث"
                  onPress={() => setFilters((current) => ({ ...current, query: '' }))}
                  style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                >
                  <Icon name="x" size={20} color={color.text.secondary} />
                </Pressable>
              ) : null}
            </View>
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="تصفية حسب الجهاز"
              style={styles.applianceObjects}
            >
              {ACTIVE_APPLIANCE_FILTERS.map((option) => (
                <SceneObject
                  key={option.value ?? 'all'}
                  title={option.labelAr}
                  brandAsset={option.value ? applianceBrandAsset(option.value) : undefined}
                  selected={filters.appliance === option.value}
                  accessibilityLabel={`تصفية حسب الجهاز: ${option.labelAr}`}
                  onPress={() => selectAppliance(option.value)}
                />
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('discovery.filters')}
              accessibilityState={{ expanded: panelOpen }}
              aria-expanded={panelOpen}
              onPress={() => {
                Keyboard.dismiss();
                setDraft(filters);
                setPanelOpen((open) => !open);
              }}
              style={({ pressed }) => [styles.filterToggle, pressed && styles.pressed]}
            >
              <Icon name="sliders" size={20} color={color.brand.navy} />
              <Text style={styles.filterToggleText}>{t('discovery.filters')}</Text>
              <Icon
                name={panelOpen ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={color.brand.navy}
              />
            </Pressable>
            {activeCount > 0 ? (
              <View style={styles.summary}>
                <Text style={styles.summaryText}>التصفية الحالية: {activeSummary.join('، ')}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="مسح كل المرشحات والبحث"
                  onPress={clearAll}
                  style={({ pressed }) => [styles.summaryReset, pressed && styles.pressed]}
                >
                  <Icon name="rotate-ccw" size={16} color={color.brand.navy} />
                  <Text style={styles.resetText}>إعادة ضبط</Text>
                </Pressable>
              </View>
            ) : null}
            {panelOpen ? (
              <Animated.View entering={FadeInDown.duration(220).reduceMotion(ReduceMotion.System)}>
                <Card background={color.surface.base} padded style={styles.panel}>
                  {specialtyOptions.length > 0 ? (
                    <FilterGroup label="التخصص والخدمة">
                      {specialtyOptions.map((service) => (
                        <Chip
                          key={service.id}
                          label={service.nameAr}
                          selectionMode="multiple"
                          selected={draft.serviceId === service.id}
                          accessibilityLabel={`التخصص والخدمة: ${service.nameAr}`}
                          onPress={() =>
                            setDraft((current) => ({
                              ...current,
                              specialty: current.serviceId === service.id ? null : service.nameAr,
                              serviceId: current.serviceId === service.id ? null : service.id,
                            }))
                          }
                        />
                      ))}
                    </FilterGroup>
                  ) : null}
                  <FilterGroup label="مناطق الخدمة">
                    {SERVICE_AREA_OPTIONS.map((option) => (
                      <Chip
                        key={option.value}
                        label={option.labelAr}
                        selectionMode="multiple"
                        selected={draft.area === option.value}
                        accessibilityLabel={`مناطق الخدمة: ${option.labelAr}`}
                        onPress={() =>
                          setDraft((current) => ({
                            ...current,
                            area: current.area === option.value ? null : option.value,
                          }))
                        }
                      />
                    ))}
                  </FilterGroup>
                  <FilterGroup label="التقييم">
                    {RATING_OPTIONS.map((option) => (
                      <Chip
                        key={option.labelAr}
                        label={option.labelAr}
                        selectionMode="multiple"
                        selected={draft.minRating === option.value}
                        accessibilityLabel={`التقييم: ${option.labelAr}`}
                        onPress={() =>
                          setDraft((current) => ({ ...current, minRating: option.value }))
                        }
                      />
                    ))}
                  </FilterGroup>
                  <FilterGroup label="التوفر">
                    <Chip
                      label="المتاحون فقط"
                      selectionMode="multiple"
                      selected={draft.availableOnly}
                      accessibilityLabel="التوفر: المتاحون فقط"
                      onPress={() =>
                        setDraft((current) => ({
                          ...current,
                          availableOnly: !current.availableOnly,
                        }))
                      }
                    />
                  </FilterGroup>
                  <View style={styles.panelActions}>
                    <SceneAction
                      label={t('discovery.apply')}
                      style={styles.panelAction}
                      onPress={() => {
                        Keyboard.dismiss();
                        setFilters((current) => ({
                          ...draft,
                          query: current.query,
                          appliance: current.appliance,
                        }));
                        setPanelOpen(false);
                      }}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="مسح كل المرشحات والبحث"
                      onPress={clearAll}
                      style={({ pressed }) => [styles.reset, pressed && styles.pressed]}
                    >
                      <Text style={styles.resetText}>{t('discovery.clear')}</Text>
                    </Pressable>
                  </View>
                </Card>
              </Animated.View>
            ) : null}
          </View>
          {status === 'loading' ? <ListLoading label={t('state.loading')} /> : null}
          {status === 'error' ? (
            <ListError
              title={t('discovery.error.title')}
              message="لم نتمكن من تحميل قائمة الفنيين الآن. تحقق من اتصالك بالإنترنت وحاول مرة أخرى."
              retryLabel={t('state.retry')}
              onRetry={retry}
            />
          ) : null}
          {status === 'loaded' && data !== null ? (
            results.length === 0 ? (
              <DiscoveryEmptyState
                hasActiveFilters={activeCount > 0}
                catalogEmpty={emptyKind === 'catalog'}
                activeFilters={activeFilterChips}
                onRemoveFilter={removeFilter}
                onEditSearch={editSearch}
                onClearFilters={clearAll}
                onRetry={retry}
                onGuide={() => {
                  Keyboard.dismiss();
                  router.push('/(customer)/maintenance');
                }}
              />
            ) : (
              <SceneSection
                style={styles.list}
                title={`نتائج البحث (${formatArNumber(results.length)})`}
                eyebrow="قارن ثم اختر"
                body={`${t('discovery.results.order')} — ${t('discovery.results.body')}`}
              >
                {results.map((technician) => {
                  const matchReasons = getTechnicianMatchReasons(technician, {
                    appliance: filters.appliance,
                    applianceLabel: filters.appliance !== null ? applianceLabel : null,
                    serviceLabel: selectedSpecialtyName,
                    area: filters.area,
                    availableOnly: filters.availableOnly,
                    faultSymptomTitle:
                      context !== null &&
                      context.faultId !== null &&
                      filters.appliance === context.applianceSlug
                        ? context.symptomTitleAr
                        : null,
                  });
                  return (
                    <TechnicianResultCard
                      key={technician.id}
                      technician={technician}
                      matchReasons={matchReasons}
                      onPress={() => {
                        Keyboard.dismiss();
                        router.push({
                          pathname: '/(customer)/technician/[id]',
                          params: {
                            id: technician.id,
                            ...(filters.appliance !== null
                              ? { appliance: filters.appliance }
                              : {}),
                            ...(context !== null && filters.appliance === context.applianceSlug
                              ? { symptomId: context.symptomId }
                              : {}),
                          },
                        });
                      }}
                    />
                  );
                })}
              </SceneSection>
            )
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupLabel}>{label}</Text>
      <View style={styles.groupChips}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: color.surface.subtle,
  },
  navigation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingHorizontal: spacing[5],
    paddingBottom: spacing[3],
    backgroundColor: color.brand.navy,
  },
  navigationTitle: {
    flex: 1,
    ...type.h3,
    color: color.surface.base,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  iconButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingTop: spacing[5],
    paddingBottom: spacing[8],
  },
  heroHeader: {
    paddingHorizontal: spacing[5],
  },
  editorial: {
    paddingHorizontal: spacing[5],
  },
  applianceObjects: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[3],
    marginVertical: spacing[4],
  },
  panelAction: {
    flexGrow: 1,
  },
  context: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    marginTop: spacing[3],
    padding: spacing[3],
    backgroundColor: color.brand.goldSoft,
    borderRadius: radius.md,
  },
  contextText: {
    flex: 1,
    ...type.caption,
    color: color.brand.navy,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  searchSection: {
    marginTop: spacing[5],
  },
  sectionTitle: {
    ...type.h3,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    borderWidth: 1,
    borderColor: color.border.default,
    borderRadius: radius.md,
    backgroundColor: color.surface.base,
    paddingHorizontal: spacing[3],
    marginTop: spacing[3],
  },
  search: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    ...type.body,
    color: color.text.primary,
    paddingVertical: spacing[3],
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  pressed: {
    opacity: 0.75,
  },
  filterToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    borderWidth: 1,
    borderColor: color.border.default,
    backgroundColor: color.surface.base,
    borderRadius: radius.md,
    paddingHorizontal: spacing[4],
    minHeight: 52,
  },
  filterToggleText: {
    flex: 1,
    ...type.bodyMedium,
    color: color.brand.navy,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  summary: {
    marginTop: spacing[3],
    gap: spacing[1],
  },
  summaryText: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  summaryReset: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    minHeight: 44,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing[2],
  },
  panel: {
    marginTop: spacing[3],
    gap: spacing[4],
  },
  group: {
    gap: spacing[2],
  },
  groupLabel: {
    ...type.cardTitle,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  groupChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  panelActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[3],
  },
  apply: {
    flexGrow: 1,
    backgroundColor: color.brand.navy,
    borderRadius: radius.md,
    minHeight: 50,
    padding: spacing[3],
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyText: {
    ...type.button,
    color: color.surface.base,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  reset: {
    flexGrow: 1,
    borderWidth: 1,
    borderColor: color.border.default,
    backgroundColor: color.surface.base,
    borderRadius: radius.md,
    minHeight: 50,
    padding: spacing[3],
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetText: {
    ...type.bodyMedium,
    color: color.brand.navy,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  list: {
    gap: spacing[3],
    marginTop: spacing[5],
  },
});

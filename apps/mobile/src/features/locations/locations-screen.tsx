/**
 * Customer Locations screen (Profile > Locations).
 *
 * Server-truth management of the customer's saved service addresses:
 * list (default badge), add/edit (label + optional address parts), set or
 * clear the default, and soft-delete with confirmation. No map, no
 * coordinates, no mock data.
 *
 * Presented as a full-screen surface with an AppHeader back action. The
 * customer route group renders its global tab bar for every non-flow
 * route, so the screen owns a full-screen Modal shell: the account-level
 * journey never renders behind the bottom tabs.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeleteLocationDialog } from './components/delete-location-dialog';
import { LocationCard } from './components/location-card';
import { LocationFormDialog } from './components/location-form-dialog';
import { locationCountLabel } from './location-presentation';
import { useLocationsViewModel } from './use-locations-view-model';

import type { LocationsDataSource } from './location-types';

import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';
import {
  ActionButton,
  AppHeader,
  ListEmpty,
  ListError,
  ListLoading,
  PageTitle,
  SectionHeading,
  type,
} from '@/ui';

interface LocationsScreenProps {
  /** Injectable data source (QA/tests); production uses the real API. */
  source?: LocationsDataSource;
}

export default function LocationsScreen({ source }: LocationsScreenProps = {}) {
  const router = useRouter();
  const vm = useLocationsViewModel(source);
  useRefreshOnFocus(vm.refresh);

  const goBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(customer)/profile');
    }
  }, [router]);

  const count = vm.locations.length;

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={goBack}
    >
      <View style={styles.root}>
        <AppHeader onPressBack={goBack} />
        <SafeAreaView edges={['bottom']} style={styles.body}>
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <PageTitle
              eyebrow="حسابي"
              title="مواقعي"
              body="أضف مواقعك المحفوظة واختر الموقع الافتراضي لطلبات الخدمة."
            />

            {vm.status === 'loading' ? <ListLoading label="جارٍ تحميل المواقع…" /> : null}

            {vm.status === 'error' ? (
              <ListError
                title="تعذر تحميل المواقع"
                message={vm.error?.message ?? ''}
                retryLabel="إعادة المحاولة"
                onRetry={vm.retry}
              />
            ) : null}

            {vm.status === 'loaded' ? (
              <View style={styles.section}>
                <SectionHeading
                  title="المواقع المحفوظة"
                  body={count > 0 ? locationCountLabel(count) : undefined}
                />

                {vm.defaultError !== null ? (
                  <View accessibilityRole="alert" style={styles.inlineError}>
                    <Text style={styles.inlineErrorText}>{vm.defaultError}</Text>
                  </View>
                ) : null}

                {count === 0 ? (
                  <ListEmpty
                    icon="map-pin"
                    iconLabel="مواقع محفوظة"
                    brandAsset="home-service"
                    title="لا توجد مواقع محفوظة بعد"
                    body="أضف موقعًا مثل المنزل أو العمل لتختاره عند طلب خدمة."
                    actionLabel="إضافة موقع"
                    onAction={vm.openCreateForm}
                  />
                ) : (
                  <>
                    <ActionButton
                      variant="primary"
                      icon="plus"
                      label="إضافة موقع"
                      onPress={vm.openCreateForm}
                    />
                    <View style={styles.list}>
                      {vm.locations.map((location) => (
                        <LocationCard
                          key={location.id}
                          location={location}
                          isDefault={vm.preferredLocationId === location.id}
                          defaultLoading={vm.defaultBusyId === location.id}
                          defaultDisabled={vm.defaultBusy && vm.defaultBusyId !== location.id}
                          onSetDefault={(target) => vm.setDefault(target.id)}
                          onClearDefault={(target) => vm.clearDefault(target.id)}
                          onEdit={vm.openEditForm}
                          onDelete={vm.requestDelete}
                        />
                      ))}
                    </View>
                  </>
                )}
              </View>
            ) : null}

            <View style={styles.bottomSpacer} />
          </ScrollView>
        </SafeAreaView>

        {vm.form !== null ? (
          <LocationFormDialog
            mode={vm.form.mode}
            draft={vm.form.draft}
            errors={vm.form.errors}
            saving={vm.form.saving}
            saveError={vm.form.saveError}
            onChangeField={vm.updateDraftField}
            onClose={vm.closeForm}
            onSubmit={vm.saveForm}
          />
        ) : null}

        {vm.pendingDelete !== null ? (
          <DeleteLocationDialog
            location={vm.pendingDelete}
            isDefault={vm.preferredLocationId === vm.pendingDelete.id}
            busy={vm.deleteBusy}
            error={vm.deleteError}
            onCancel={vm.cancelDelete}
            onConfirm={vm.confirmDelete}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: color.surface.subtle,
  },
  body: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[4],
    paddingBottom: spacing[8],
  },
  section: {
    marginTop: spacing[4],
    gap: spacing[3],
  },
  list: {
    gap: spacing[3],
  },
  inlineError: {
    backgroundColor: color.error.soft,
    borderWidth: 1,
    borderColor: color.error.DEFAULT,
    borderRadius: radius.md,
    padding: spacing[3],
  },
  inlineErrorText: {
    ...type.body,
    color: color.error.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  bottomSpacer: {
    height: spacing[6],
  },
});

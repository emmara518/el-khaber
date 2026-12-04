/**
 * Customer Favorites screen (docs/04_UI_UX.md §10 — المفضلة tab).
 *
 * The customer's saved technicians/merchants for quick access. States:
 * loading skeleton → populated cards → honest empty state (CTA to
 * browse technicians) → error + retry. Pull-to-refresh follows the
 * order-tracking pattern. Removal is confirm-less and immediate
 * (established delete pattern) with optimistic rollback on failure.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { useRouter } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useFavoritesViewModel } from './use-favorites-view-model';

import type { FavoriteItem } from './favorites-types';

import { useI18n } from '@/i18n/use-i18n';
import { AppHeader, Avatar, Card, Icon, ListEmpty, ListError, ListLoading, PageTitle, RatingStars, type } from '@/ui';
import { BrandImage } from '@/ui/brand-image';
import { CONTENT_MAX_WIDTH } from '@/ui/layout';

export default function FavoritesScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const {
    status,
    data,
    error,
    removingId,
    removeError,
    remove,
    clearRemoveError,
    retry,
  } = useFavoritesViewModel();

  const goBrowse = () => {
    // Empty-state CTA: the fastest path back to discovery.
    router.push('/(customer)/find-technician');
  };

  const openFavorite = (item: FavoriteItem) => {
    if (item.kind === 'technician' && item.technicianId !== null) {
      router.push({ pathname: '/(customer)/technician/[id]', params: { id: item.technicianId } });
      return;
    }
    if (item.kind === 'merchant' && item.merchantId !== null) {
      // The customer merchant surface is the store (products storefront).
      router.push('/(customer)/store');
    }
  };

  return (
    <View style={styles.root}>
      <AppHeader onPressNotifications={() => router.push('/(customer)/notifications')} onPressAvatar={() => router.push('/(customer)/profile')} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={status === 'loading'} onRefresh={retry} />}
      >
        <View style={styles.editorial}>
          <PageTitle
            eyebrow="محفوظاتك"
            title={t('favorites.title')}
            body={t('favorites.subtitle')}
          />
          {status === 'loading' ? <ListLoading label={t('state.loading')} brandAsset="favorites" /> : null}
          {status === 'error' ? (
            <ListError
              title={t('favorites.error.title')}
              message={error?.message ?? ''}
              retryLabel={t('state.retry')}
              onRetry={retry}
            />
          ) : null}
          {status === 'loaded' && data !== null ? (
            data.length === 0 ? (
              <ListEmpty
                brandAsset="favorites"
                icon="heart"
                iconLabel="لا يوجد في المفضلة"
                title={t('favorites.empty.title')}
                body={t('favorites.empty.body')}
                actionLabel={t('favorites.empty.cta')}
                onAction={goBrowse}
              />
            ) : (
              <>
                {removeError !== null ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="إخفاء رسالة الخطأ"
                    onPress={clearRemoveError}
                    style={styles.removeError}
                  >
                    <Icon name="alert-circle" size={16} color={color.error.DEFAULT} />
                    <Text style={styles.removeErrorText}>{removeError}</Text>
                  </Pressable>
                ) : null}
                <View style={styles.list}>
                  {data.map((item) => (
                    <FavoriteCard
                      key={item.id}
                      item={item}
                      removing={removingId === item.id}
                      onPress={() => openFavorite(item)}
                      onRemove={() => remove(item.id)}
                    />
                  ))}
                </View>
              </>
            )
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

function FavoriteCard({
  item,
  removing,
  onPress,
  onRemove,
}: {
  item: FavoriteItem;
  removing: boolean;
  onPress: () => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  return (
    <Card background={color.surface.base} padded style={styles.card}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`فتح ${item.titleAr}`}
          onPress={onPress}
          style={({ pressed }) => [styles.identity, pressed && styles.pressed]}
        >
          <Avatar
            initials={item.initialsAr}
            imageUrl={item.imageUrl}
            size={52}
            accessibilityLabel={item.titleAr}
          />
          <View style={styles.identityCopy}>
            <Text style={styles.title} numberOfLines={1}>
              {item.titleAr}
            </Text>
            {item.subtitleAr.length > 0 ? (
              <Text style={styles.subtitle} numberOfLines={1}>
                {item.subtitleAr}
              </Text>
            ) : null}
            {item.rating !== null ? (
              <RatingStars rating={item.rating} reviewCount={item.reviewCount ?? 0} size="sm" />
            ) : null}
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t('favorites.remove')} ${item.titleAr}`}
          accessibilityState={{ busy: removing }}
          onPress={onRemove}
          disabled={removing}
          style={({ pressed }) => [styles.removeButton, pressed && styles.pressed, removing && styles.removing]}
        >
          <BrandImage name="favorites" size={28} />
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: color.surface.subtle,
  },
  content: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    paddingBottom: spacing[8],
  },
  editorial: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[4],
  },
  removeError: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    backgroundColor: color.error.soft,
    borderRadius: radius.md,
    padding: spacing[3],
    marginTop: spacing[4],
  },
  removeErrorText: {
    flex: 1,
    ...type.caption,
    color: color.error.DEFAULT,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  list: {
    gap: spacing[3],
    marginTop: spacing[4],
  },
  card: {
    gap: spacing[2],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
  },
  identity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    minWidth: 0,
  },
  identityCopy: {
    flex: 1,
    minWidth: 0,
    gap: spacing[1],
  },
  title: {
    ...type.cardTitle,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  subtitle: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  removeButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  removing: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.75,
  },
});

/**
 * Merchant Catalog screen (M-C) — display-only product list.
 *
 * Search (simple text match) + category/status chips + product
 * cards (image placeholder, name, category, description, status,
 * optional price) → detail. Empty/error/loading states; "إضافة
 * منتج" CTA opens the product form screen.
 */

import { color, spacing } from '@khabir/ui-tokens';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  EMPTY_PRODUCT_FILTERS,
  PRODUCT_STATUS_OPTIONS,
  filterMerchantProducts,
  type MerchantProduct,
} from './merchant-product-types';
import { useMerchantProductsViewModel } from './use-merchant-products-view-model';

import type { MerchantProductFilters } from './merchant-product-types';
import type { MerchantProductsDataSource } from './mock-merchant-products-data-source';

import { useI18n } from '@/i18n/use-i18n';
import { formatArNumber, formatArPrice } from '@/lib/api-format';
import { ActionButton, AppHeader, Card, Chip, ListEmpty, ListError, ListLoading, PageTitle, ProductImage, SearchField, StatusBadge, type } from '@/ui';
import { CONTENT_MAX_WIDTH } from '@/ui/layout';


export default function MerchantCatalogScreen({
  source,
}: {
  source?: MerchantProductsDataSource;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const { status, data, error, retry } = useMerchantProductsViewModel(source);
  const [filters, setFilters] = useState<MerchantProductFilters>(EMPTY_PRODUCT_FILTERS);

  return (
    <View style={styles.root}>
      <AppHeader
        onPressNotifications={() => router.push('/(merchant)/notifications')}
        onPressAvatar={() => router.push('/(merchant)/profile')}
      />
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <PageTitle
          eyebrow="المتجر · الكتالوج"
          title={t('merchant.catalog.title')}
          body={t('merchant.catalog.subtitle')}
        />
        <ActionButton
          label={t('merchant.catalog.add')}
          icon="plus-circle"
          onPress={() => router.push('/(merchant)/products/new')}
        />
      </View>

      <View style={styles.editorial}>
      {status === 'loading' ? <ListLoading label={t('state.loading')} asset="merchant_products" /> : null}
      {status === 'error' ? (
        <ListError
          asset="fault_empty"
          title={t('merchant.catalog.error')}
          message={error?.message ?? ''}
          retryLabel={t('state.retry')}
          onRetry={retry}
        />
      ) : null}
      {status === 'loaded' && data ? (
        <>
          <SearchField
            accessibilityLabel="ابحث في منتجات المتجر"
            placeholder="ابحث بالاسم أو الوصف…"
            value={filters.query}
            onChangeText={(query) => setFilters((f) => ({ ...f, query }))}
            style={styles.searchField}
          />

          <View style={styles.statusRow}>
            {PRODUCT_STATUS_OPTIONS.map((option) => {
              const selected = filters.status === option.value;
              return (
                <Chip
                  key={option.labelAr}
                  label={option.labelAr}
                  selected={selected}
                  accessibilityLabel={`حالة المنتج: ${option.labelAr}${selected ? '، محدد حاليًا' : ''}`}
                  onPress={() => setFilters((f) => ({ ...f, status: option.value }))}
                />
              );
            })}
          </View>

          <Text style={styles.count}>
            عدد المنتجات: {formatArNumber(filterMerchantProducts(data, filters).length)}
          </Text>

          {renderList(filterMerchantProducts(data, filters), t)}
        </>
      ) : null}
        <View style={styles.bottomSpacer} />
      </View>
      </ScrollView>
    </View>
  );

  function renderList(
    products: ReadonlyArray<MerchantProduct>,
    translate: (key: 'merchant.catalog.empty' | 'merchant.catalog.emptyBody' | 'merchant.catalog.add') => string,
  ) {
    if (products.length === 0) {
      return (
        <ListEmpty
          asset="merchant_products"
          icon="package"
          iconLabel="لا توجد منتجات"
          title={translate('merchant.catalog.empty')}
          body={translate('merchant.catalog.emptyBody')}
          actionLabel={translate('merchant.catalog.add')}
          onAction={() =>
            router.push({ pathname: '/(merchant)/products/new', params: { deferred: '1' } })
          }
        />
      );
    }
    return (
      <View style={styles.list}>
        {products.map((product) => (
          <Pressable
            key={product.id}
            accessibilityRole="button"
            accessibilityLabel={`عرض تفاصيل ${product.nameAr}، الحالة: ${product.statusLabelAr}${
              product.price !== null ? `، السعر: ${formatArPrice(product.price)}` : ''
            }${product.stockQuantity !== null ? `، المخزون: ${formatArNumber(product.stockQuantity)}` : ''}`}
            onPress={() => router.push({ pathname: '/(merchant)/products/[id]', params: { id: product.id } })}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            <Card background={color.surface.base} padded style={styles.card}>
              <View style={styles.row}>
                <ProductImage imageUrl={product.imageUrl} nameAr={product.nameAr} size={72} />
                <View style={styles.middle}>
                  <Text style={styles.name} numberOfLines={2}>
                    {product.nameAr}
                  </Text>
                  <Text style={styles.description} numberOfLines={2}>
                    {product.descriptionAr}
                  </Text>
                  {product.price !== null ? (
                    <Text style={styles.price}>{formatArPrice(product.price)}</Text>
                  ) : (
                    <Text style={styles.noPrice}>{t('merchant.catalog.noPrice')}</Text>
                  )}
                  {product.stockQuantity !== null ? (
                    <Text style={styles.stock}>
                      {t('merchant.catalog.stock')}: {formatArNumber(product.stockQuantity)}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.side}>
                  <StatusBadge status={product.status} label={product.statusLabelAr} />
                </View>
              </View>
            </Card>
          </Pressable>
        ))}
      </View>
    );
  }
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
  header: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[4],
    paddingBottom: spacing[2],
    gap: spacing[3],
  },
  editorial: {
    paddingHorizontal: spacing[5],
    paddingTop: spacing[2],
  },
  searchField: {
    marginTop: spacing[4],
  },
  chips: {
    flexDirection: 'row',
    gap: spacing[2],
    paddingVertical: spacing[3],
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  pressed: {
    opacity: 0.75,
  },
  count: {
    ...type.caption,
    color: color.text.secondary,
    marginVertical: spacing[3],
    textAlign: 'right',
  },
  list: {
    gap: spacing[3],
  },
  card: {
    gap: 0,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[3],
  },
  middle: {
    flex: 1,
    minWidth: 0,
    gap: spacing[1],
  },
  name: {
    ...type.cardTitle,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  description: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  price: {
    ...type.bodyMedium,
    color: color.brand.navy,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  noPrice: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  stock: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  side: {
    alignItems: 'flex-end',
  },
  bottomSpacer: {
    height: spacing[6],
  },
});

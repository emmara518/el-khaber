/**
 * Route screen: Edit Product (M-D) — edit mode prefilled from the
 * shared session source by typed product id; the id is preserved.
 *
 * Lives behind the merchant-products async chunk (see `./screens.ts`):
 * the whole view-model lifecycle (loading / error / missing states)
 * moved here from the route file so none of it sits in the entry
 * bundle.
 *
 * A missing/unknown id is an honest "not found" state — never an
 * empty form that would PATCH a non-existent product.
 */

import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';


import { sharedMerchantProductsSource } from './api-merchant-products-data-source';
import MerchantProductFormScreen from './merchant-product-form-screen';
import {
  draftFromProduct,
  findMerchantProduct,
} from './merchant-product-types';
import { useMerchantProductsViewModel } from './use-merchant-products-view-model';

import { useI18n } from '@/i18n/use-i18n';
import { AppHeader, ListEmpty, ListError } from '@/ui';

export default function EditProductRouteScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const productId = typeof params.id === 'string' ? params.id : '';
  const { status, data, error, retry } = useMerchantProductsViewModel(sharedMerchantProductsSource);

  if (status === 'loading') {
    return (
      <View
        accessibilityRole="progressbar"
        style={styles.center}
      >
        <ActivityIndicator size="large" />
      </View>
    );
  }
  if (status === 'error') {
    return (
      <View style={styles.root}>
        <AppHeader />
        <View style={styles.body}>
          <ListError
            title={t('merchant.catalog.error')}
            message={error?.message ?? ''}
            retryLabel={t('state.retry')}
            onRetry={retry}
          />
        </View>
      </View>
    );
  }
  const product = findMerchantProduct(data ?? [], productId);
  if (product === null) {
    return (
      <View style={styles.root}>
        <AppHeader />
        <View style={styles.body}>
          <ListEmpty
            icon="package"
            iconLabel="منتج غير موجود"
            title={t('merchant.product.missing')}
            body={t('merchant.product.missingBody')}
            actionLabel={t('merchant.product.backToCatalog')}
            onAction={() => router.replace('/(merchant)/products')}
          />
        </View>
      </View>
    );
  }
  return (
    <MerchantProductFormScreen
      key={product.id}
      mode="edit"
      productId={product.id}
      initial={draftFromProduct(product)}
      source={sharedMerchantProductsSource}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
});

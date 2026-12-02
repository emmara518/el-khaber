/**
 * Route screen: Merchant Product Details (M-C + M-D).
 *
 * Lives behind the merchant-products async chunk (see
 * `./screens.ts`): the route file lazy-loads this module, so the
 * parameter parsing, the shared session source and the detail screen
 * implementation are never pulled into the entry bundle.
 *
 * Typed product id; the screen owns a single data source + view-model
 * (no duplicate fetch at the route level).
 */

import { useLocalSearchParams } from 'expo-router';

import { sharedMerchantProductsSource } from './api-merchant-products-data-source';
import MerchantProductDetailScreen from './merchant-product-detail-screen';

export default function MerchantProductDetailRouteScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const productId = typeof params.id === 'string' ? params.id : '';

  return (
    <MerchantProductDetailScreen
      productId={productId}
      source={sharedMerchantProductsSource}
    />
  );
}

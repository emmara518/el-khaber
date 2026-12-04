/**
 * Route screen: Add Product (M-D).
 *
 * Lives behind the merchant-products async chunk (see `./screens.ts`):
 * create mode with the shared session source so created products appear
 * in catalog/detail immediately.
 */

import { useLocalSearchParams } from 'expo-router';

import { sharedMerchantProductsSource } from './api-merchant-products-data-source';
import MerchantProductFormScreen from './merchant-product-form-screen';

export default function NewProductRouteScreen() {
  const params = useLocalSearchParams<{ deferred?: string }>();
  void params;
  return <MerchantProductFormScreen mode="create" source={sharedMerchantProductsSource} />;
}

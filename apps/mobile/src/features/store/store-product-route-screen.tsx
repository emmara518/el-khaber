/**
 * Route screen: Store product detail (shared by the Customer and
 * Technician shells).
 *
 * Lives behind the store async chunk (see `./screens.ts`): the route
 * files lazy-load this module with a `role` prop, so the product
 * screen, its safe-back wiring and the chat dialog are never pulled
 * into the entry bundle.
 */

import { useLocalSearchParams, useRouter } from 'expo-router';

import { StoreProductScreen } from './store-product-screen';

import { useSafeBack } from '@/features/customer/components/use-safe-back';


export default function StoreProductRouteScreen({ role }: { role: 'customer' | 'technician' }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const productId = typeof params.id === 'string' ? params.id : '';
  const back = useSafeBack(role === 'customer' ? '/(customer)/store' : '/(technician)/store');
  if (role === 'customer') {
    return (
      <StoreProductScreen
        role="customer"
        productId={productId}
        onPressNotifications={() => router.push('/(customer)/notifications')}
        onPressAvatar={() => router.push('/(customer)/profile')}
        onBack={back}
      />
    );
  }
  return (
    <StoreProductScreen
      role="technician"
      productId={productId}
      onPressNotifications={() => router.push('/(technician)/notifications')}
      onPressAvatar={() => router.push('/(technician)/profile')}
      onBack={back}
    />
  );
}

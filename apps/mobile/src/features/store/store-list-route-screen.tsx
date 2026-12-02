/**
 * Route screen: Store list (shared by the Customer and Technician
 * shells — same public product catalog).
 *
 * Lives behind the store async chunk (see `./screens.ts`): the route
 * files lazy-load this module with a `role` prop, so the catalog
 * screen and its callbacks are never pulled into the entry bundle.
 */

import { useRouter } from 'expo-router';

import { StoreListScreen } from './store-list-screen';

export default function StoreListRouteScreen({ role }: { role: 'customer' | 'technician' }) {
  const router = useRouter();
  if (role === 'customer') {
    return (
      <StoreListScreen
        role="customer"
        onPressNotifications={() => router.push('/(customer)/notifications')}
        onPressAvatar={() => router.push('/(customer)/profile')}
        onOpenProduct={(id) => router.push({ pathname: '/(customer)/store/[id]', params: { id } })}
      />
    );
  }
  return (
    <StoreListScreen
      role="technician"
      onPressNotifications={() => router.push('/(technician)/notifications')}
      onPressAvatar={() => router.push('/(technician)/profile')}
      onOpenProduct={(id) => router.push({ pathname: '/(technician)/store/[id]', params: { id } })}
    />
  );
}

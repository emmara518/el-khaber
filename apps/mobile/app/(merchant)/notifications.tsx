import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/notifications/screens').then((m) => ({ default: m.MerchantNotificationsRouteScreen })),
);

/**
 * Route entry: Merchant Notifications (real API-backed, shared view model).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantNotificationsRoute() {
  return <Screen />;
}

import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/notifications/screens').then((m) => ({ default: m.CustomerNotificationsRouteScreen })),
);

/**
 * Route entry: Customer Notifications center (PHASE 9).
 * Real API-backed list with read / read-all; in-app only (no push).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function NotificationsRoute() {
  return <Screen />;
}

import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/notifications/screens').then((m) => ({ default: m.TechnicianNotificationsRouteScreen })),
);

/**
 * Route entry: Technician Notifications (T-H). Real API-backed list via
 * the shared notifications view model/data source (role-agnostic).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianNotificationsRoute() {
  return <Screen />;
}

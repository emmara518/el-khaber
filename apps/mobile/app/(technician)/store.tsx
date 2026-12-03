import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/store/screens').then((m) => ({ default: m.StoreListRouteScreen })),
);

/**
 * Route entry: Technician Store (same public product catalog as Customer).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianStoreRoute() {
  return <Screen role="technician" />;
}

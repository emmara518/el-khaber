import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/technician/requests/screens').then((m) => ({ default: m.TechnicianRequestsRouteScreen })),
);

/**
 * Route entry: Technician Requests list (T-C). Presentation lives
 * in the feature folder behind `useTechnicianRequestsViewModel`
 * backed by the real API adapter.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianOrdersRoute() {
  return <Screen />;
}

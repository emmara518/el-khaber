import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/technician/requests/screens').then((m) => ({ default: m.TechnicianRequestDetailRouteScreen })),
);

/**
 * Route entry: Technician Request Details (T-C).
 * Typed request id; unknown ids render a safe missing state with
 * an exit to the list. Accept/reject follow the documented policy
 * (pending→accepted, pending|accepted→cancelled).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianOrderDetailRoute() {
  return <Screen />;
}

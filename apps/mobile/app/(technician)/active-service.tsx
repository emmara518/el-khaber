import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/technician/requests/screens').then((m) => ({ default: m.TechnicianActiveServiceRouteScreen })),
);

/**
 * Route entry: Technician Active Service (T-D).
 * Typed request id via `?id=`; shares the shared request session
 * source so list/detail/active transitions stay consistent. Terminal
 * states render without any mutation actions.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function ActiveServiceRoute() {
  return <Screen />;
}

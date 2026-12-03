import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/technician/account/technician-account-screen'));

/**
 * Route entry: Technician account.
 * Contact editing (PATCH /me) and password rotation. Verification flags
 * remain read-only server state; password success logs out to /login.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianAccountRoute() {
  return <Screen />;
}

import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/customer/discovery/technician-search-screen'));

/**
 * Route entry: Technician Search (Batch C).
 * Real discovery experience. Contract preserved: `?symptomId=` carries
 * the Fault Guide context (resolved through the existing Fault
 * Guide data boundary, appliance pre-filtered but editable).
 * General search works with no params.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function FindTechnicianRoute() {
  return <Screen />;
}

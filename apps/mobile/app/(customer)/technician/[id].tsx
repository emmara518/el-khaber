import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/customer/discovery/technician-profile-screen'));

/**
 * Route entry: Technician Profile (Batch C).
 * Dynamic id is typed (`useLocalSearchParams<{ id }>`) and unknown
 * ids render a safe missing-technician state with a back exit.
 * Context params (`appliance`, `symptomId`) survive for the
 * Batch-D service-request handoff.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianProfileRoute() {
  return <Screen />;
}

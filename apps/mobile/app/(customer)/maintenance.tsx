import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/customer/fault-guide/fault-guide-screen'));

/**
 * Route entry: Maintenance = Fault Guide (Batch B).
 * Full flow (appliance → symptom → result) lives in the feature
 * folder behind `useFaultGuideViewModel` + `faultGuideReducer`.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MaintenanceRoute() {
  return <Screen />;
}

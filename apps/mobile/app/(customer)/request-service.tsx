import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/customer/service-request/service-request-route-screen'));

/**
 * Route entry: Service Request (Batch D) — consumes the unchanged
 * Batch-C handoff contract (`?technicianId=&appliance=&symptomId=`)
 * and hosts the 7-step request form. Exiting abandons the draft
 * without creating anything.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function RequestServiceRoute() {
  return <Screen />;
}

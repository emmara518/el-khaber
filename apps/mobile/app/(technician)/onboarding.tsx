import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/technician/onboarding/technician-onboarding-route-screen'));

/**
 * Route entry: Technician Onboarding (T-B).
 * Stepped flow (info → specialty → appliances → services → areas →
 * review → submit → pending). Rejected/action_required techs arrive
 * with `?resume=1` and continue from their saved draft.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianOnboardingRoute() {
  return <Screen />;
}

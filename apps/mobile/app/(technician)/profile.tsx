import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/technician/profile/technician-profile-route-screen'));

/**
 * Route entry: Technician Profile (T-B).
 * Approved → view + edit; pending → status + read-only summary;
 * rejected/action_required → status + update-data entry into the
 * prefilled onboarding flow. Other tabs stay placeholders.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianProfileRoute() {
  return <Screen />;
}

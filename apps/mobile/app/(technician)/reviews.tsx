import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/technician/reviews/technician-reviews-screen'));

/**
 * Route entry: Technician Reviews (T-E). Presentation of received
 * ratings behind `useTechnicianReviewsViewModel` (mock today, real
 * API adapter later without touching this file).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianReviewsRoute() {
  return <Screen />;
}

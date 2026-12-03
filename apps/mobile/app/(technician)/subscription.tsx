import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/subscriptions/subscription-screen'));

/**
 * Route entry: Technician subscription. Renders the shared role-parameterized
 * subscription experience (the same component the customer and merchant
 * shells use). Manual payment proof + renewal cancel are handled inside.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianSubscriptionRoute() {
  return <Screen role="technician" />;
}

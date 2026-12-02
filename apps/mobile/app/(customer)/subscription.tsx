import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/subscriptions/subscription-screen'));

/**
 * Route entry: Customer subscription. Renders the shared role-parameterized
 * subscription experience (same component the merchant shell uses).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function CustomerSubscriptionRoute() {
  return <Screen role="customer" />;
}

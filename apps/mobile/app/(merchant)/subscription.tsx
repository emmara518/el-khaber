import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/subscriptions/subscription-screen'));

/**
 * Route entry: Merchant subscription. Reuses the shared subscription
 * experience driven by the role-scoped merchant endpoints
 * (`/merchant/subscription/current`, `/merchant/subscription/payment`).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantSubscriptionRoute() {
  return <Screen role="merchant" />;
}

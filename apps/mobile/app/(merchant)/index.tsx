import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/merchant/home/merchant-home-screen'));

/**
 * Route entry: Merchant Home (M-A). Presentation lives in the
 * feature folder behind `useMerchantHomeViewModel` backed by the real
 * API adapter.
 * Products/messages/profile tabs remain explicit placeholders until
 * their assigned batches.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantHomeRoute() {
  return <Screen />;
}

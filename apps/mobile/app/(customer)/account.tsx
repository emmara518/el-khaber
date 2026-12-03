import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/customer/account/customer-account-screen'));

/**
 * Route entry: Customer Account.
 * Presentation and data lifecycle live in the `customer/account` feature.
 * Rendered as a full-screen surface with its own AppHeader back action.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function AccountRoute() {
  return <Screen />;
}

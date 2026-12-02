import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/customer/home/customer-home-screen'));

/**
 * Route entry: Customer Home. The screen body lives in
 * `src/features/customer/home/customer-home-screen.tsx` and is
 * driven by the `useCustomerHomeViewModel` hook backed by the real API
 * adapter (`ApiCustomerHomeDataSource`).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function HomeRoute() {
  return <Screen />;
}

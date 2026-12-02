import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/customer/profile/customer-profile-screen'));

/**
 * Route entry: Customer Profile. Presentation lives in the feature
 * folder behind the `useCustomerProfileViewModel` hook. Logout uses
 * the existing auth store; subscription rows are entry-only in this
 * phase (full logic ships later).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function ProfileRoute() {
  return <Screen />;
}

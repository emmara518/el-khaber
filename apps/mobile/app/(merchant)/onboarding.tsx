import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/merchant/onboarding/merchant-onboarding-route-screen'));

/**
 * Route entry: Merchant Onboarding (M-B).
 * Stepped flow (identity → business → contact → review → submit →
 * pending). Rejected/action_required merchants arrive via the
 * update-data entry with `?resume=1` and continue with saved data.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantOnboardingRoute() {
  return <Screen />;
}

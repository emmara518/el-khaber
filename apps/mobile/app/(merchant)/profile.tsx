import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/merchant/profile/merchant-profile-screen'));

/**
 * Route entry: Merchant Profile (M-B) — PUBLIC store-facing profile.
 * Verification state shows as a badge + status card with guidance;
 * rejected/action_required get an update-data entry into onboarding.
 * Account settings remain a separate route.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantProfileRoute() {
  return <Screen />;
}

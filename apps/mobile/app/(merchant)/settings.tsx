import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/merchant/settings/merchant-settings-screen'));

/**
 * Route entry: Merchant Settings (M-B) — ACCOUNT settings
 * (profile entry, verification entry, onboarding entry,
 * notifications placeholder, support, logout).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantSettingsRoute() {
  return <Screen />;
}

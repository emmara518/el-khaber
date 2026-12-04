import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/kyc/kyc-screen'));

/**
 * Route entry: Merchant KYC. Renders the shared role-aware verification
 * flow (documents, upload, submit, review states).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantKycRoute() {
  return <Screen role="merchant" />;
}

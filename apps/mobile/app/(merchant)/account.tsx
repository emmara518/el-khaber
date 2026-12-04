import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/merchant/account/merchant-account-screen'));

/**
 * Route entry: Merchant Account (login identity + credentials).
 * Account phone/email go through PATCH /me; the store contact phone
 * remains on the merchant profile surface.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantAccountRoute() {
  return <Screen />;
}

import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/merchant/products/screens').then((m) => ({ default: m.MerchantCatalogRouteScreen })),
);

/**
 * Route entry: Merchant Catalog (M-C) — display-only product list
 * behind `useMerchantProductsViewModel` backed by the real API adapter
 * (GET /merchant/products).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantProductsRoute() {
  return <Screen />;
}

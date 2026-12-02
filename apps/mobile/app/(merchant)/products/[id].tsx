import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/merchant/products/screens').then((m) => ({ default: m.MerchantProductDetailRouteScreen })),
);

/**
 * Route entry: Merchant Product Details (M-C + M-D).
 * Typed product id; the screen owns a single data source + view-model
 * (no duplicate fetch at the route level).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantProductDetailRoute() {
  return <Screen />;
}

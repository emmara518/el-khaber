import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/merchant/products/screens').then((m) => ({ default: m.NewProductRouteScreen })),
);

/**
 * Route entry: Add Product (M-D) — create mode with shared session
 * source so created products appear in catalog/detail immediately.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function NewProductRoute() {
  return <Screen />;
}

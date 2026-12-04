import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/merchant/products/screens').then((m) => ({ default: m.EditProductRouteScreen })),
);

/**
 * Route entry: Edit Product (M-D) — edit mode prefilled from the
 * shared session source by typed product id; the id is preserved.
 * A missing/unknown id is an honest "not found" state — never an
 * empty form that would PATCH a non-existent product.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function EditProductRoute() {
  return <Screen />;
}

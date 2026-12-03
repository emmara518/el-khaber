import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/favorites/favorites-screen'));

/**
 * Route entry: Customer Favorites (docs/04_UI_UX.md A10
 * bottom-navigation baseline). Lists the customer's saved technicians
 * and merchants with quick access back to discovery.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function CustomerFavoritesRoute() {
  return <Screen />;
}

import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/locations/locations-screen'));

/**
 * Route entry: Customer Locations.
 * Presentation and data lifecycle live in the `locations` feature folder.
 * `LocationsScreen` owns a full-screen Modal shell so the account journey
 * renders without the global bottom tab bar; back returns to the customer
 * profile when there is no navigation history.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function LocationsRoute() {
  return <Screen />;
}

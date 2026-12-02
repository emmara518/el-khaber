import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/customer/orders/order-tracking-route-screen'));

/**
 * Route entry: Order Tracking (Batch E).
 * Typed request id; unknown ids render a safe missing state with
 * an exit to the requests list. Chat opens as a dialog over this
 * screen; completion + rating render inline for completed orders.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function OrderTrackingRoute() {
  return <Screen />;
}

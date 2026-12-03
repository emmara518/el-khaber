import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/chat/message-screens').then((m) => ({ default: m.MerchantMessagesRouteScreen })),
);

/**
 * Route entry: Merchant Messages (product inquiry conversations).
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MerchantMessagesRoute() {
  return <Screen />;
}

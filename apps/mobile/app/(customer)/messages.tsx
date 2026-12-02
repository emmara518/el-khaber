import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/chat/message-screens').then((m) => ({ default: m.CustomerMessagesRouteScreen })),
);

/**
 * Route entry: Customer Messages (conversation list). The chat
 * dialog ships in Batch E against the same conversation ids.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function MessagesRoute() {
  return <Screen />;
}

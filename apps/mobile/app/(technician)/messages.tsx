import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(
  () => import('@/features/chat/message-screens').then((m) => ({ default: m.TechnicianMessagesRouteScreen })),
);

/**
 * Route entry: Technician Messages (T-G). Conversation list composed
 * from the technician's assigned requests; opening a row launches the
 * shared chat dialog in the technician role.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianMessagesRoute() {
  return <Screen />;
}

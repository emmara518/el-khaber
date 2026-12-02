import { lazyScreen } from '@/ui/lazy-screen';

const Screen = lazyScreen(() => import('@/features/technician/settings/technician-settings-screen'));

/**
 * Route entry: Technician Settings (T-E) — ACCOUNT SETTINGS
 * (profile edit entry, notifications entry, verification entry,
 * reviews entry, support, logout). The public profile remains a
 * separate screen.
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function TechnicianSettingsRoute() {
  return <Screen />;
}

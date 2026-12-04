/**
 * Route screen: Technician Active Service (T-D).
 *
 * Lives behind the technician-requests async chunk (see `./screens.ts`):
 * the route file lazy-loads this module, so the active-service screen,
 * the chat dialog and the shared request session source are never
 * pulled into the entry bundle.
 *
 * Typed request id via `?id=`; shares the shared request session source
 * so list/detail/active transitions stay consistent. Terminal states
 * render without any mutation actions.
 */

import { useLocalSearchParams } from 'expo-router';

import TechnicianActiveServiceScreen from './technician-active-service-screen';

export default function TechnicianActiveServiceRouteScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const requestId = typeof params.id === 'string' ? params.id : '';
  return <TechnicianActiveServiceScreen requestId={requestId} />;
}

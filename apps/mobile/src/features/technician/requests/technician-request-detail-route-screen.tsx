/**
 * Route screen: Technician Request Details (T-C).
 *
 * Lives behind the technician-requests async chunk (see `./screens.ts`):
 * the route file lazy-loads this module, so the detail screen, request
 * policy and view models are never pulled into the entry bundle.
 *
 * Typed request id; unknown ids render a safe missing state with an
 * exit to the list. Accept/reject follow the documented policy
 * (pending→accepted, pending|accepted→cancelled).
 */

import { useLocalSearchParams } from 'expo-router';

import TechnicianRequestDetailScreen from './technician-request-detail-screen';

export default function TechnicianRequestDetailRouteScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const requestId = typeof params.id === 'string' ? params.id : '';
  return <TechnicianRequestDetailScreen requestId={requestId} />;
}

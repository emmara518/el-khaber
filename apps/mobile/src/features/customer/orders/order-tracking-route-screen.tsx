/**
 * Route screen: Order Tracking (Batch E).
 *
 * Lives behind the customer-orders async chunk: the route file
 * lazy-loads this module, so the tracking screen, the chat dialog and
 * the rating form are never pulled into the entry bundle.
 *
 * Typed request id; unknown ids render a safe missing state with an
 * exit to the requests list. Chat opens as a dialog over this screen;
 * completion + rating render inline for completed orders.
 */

import { useLocalSearchParams } from 'expo-router';

import OrderTrackingScreen from './order-tracking-screen';

export default function OrderTrackingRouteScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const requestId = typeof params.id === 'string' ? params.id : '';
  return <OrderTrackingScreen requestId={requestId} />;
}

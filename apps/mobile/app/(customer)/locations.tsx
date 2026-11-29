import LocationsScreen from '../../src/features/locations/locations-screen';

/**
 * Route entry: Customer Locations.
 *
 * Presentation and data lifecycle live in the `locations` feature folder.
 * `LocationsScreen` owns a full-screen Modal shell so the account journey
 * renders without the global bottom tab bar; back returns to the customer
 * profile when there is no navigation history.
 */
export default function LocationsRoute() {
  return <LocationsScreen />;
}

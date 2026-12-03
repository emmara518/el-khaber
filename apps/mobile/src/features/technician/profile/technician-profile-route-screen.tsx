/**
 * Route screen: Technician Profile (T-B).
 *
 * Lives behind the technician-profile async chunk: the route file
 * lazy-loads this module, so the profile data source and screen are
 * never pulled into the entry bundle.
 *
 * Approved → view + edit; pending → status + read-only summary;
 * rejected/action_required → status + update-data entry into the
 * prefilled onboarding flow. Other tabs stay placeholders.
 */

import { ApiTechnicianProfileDataSource } from './api-technician-profile-data-source';
import TechnicianProfileScreen from './technician-profile-screen';

export default function TechnicianProfileRouteScreen() {
  return <TechnicianProfileScreen source={new ApiTechnicianProfileDataSource()} />;
}

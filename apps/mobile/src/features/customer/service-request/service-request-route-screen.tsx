/**
 * Route screen: Service Request (Batch D).
 *
 * Lives behind the service-request async chunk: the route file
 * lazy-loads this module, so the 7-step request form and the handoff
 * contract parsing are never pulled into the entry bundle.
 *
 * Consumes the unchanged Batch-C handoff contract
 * (`?technicianId=&appliance=&symptomId=`). Exiting abandons the draft
 * without creating anything.
 */

import { useLocalSearchParams } from 'expo-router';

import ServiceRequestScreen from './service-request-screen';
import { isApplianceSlug } from './service-request-types';

export default function ServiceRequestRouteScreen() {
  const params = useLocalSearchParams<{ technicianId?: string; appliance?: string; symptomId?: string }>();
  const technicianId = typeof params.technicianId === 'string' ? params.technicianId : '';
  const appliance = typeof params.appliance === 'string' && isApplianceSlug(params.appliance)
    ? params.appliance
    : undefined;
  const symptomId =
    typeof params.symptomId === 'string' && params.symptomId.length > 0 ? params.symptomId : undefined;

  return (
    <ServiceRequestScreen
      handoff={{
        technicianId,
        ...(appliance !== undefined ? { appliance } : {}),
        ...(symptomId !== undefined ? { symptomId } : {}),
      }}
    />
  );
}

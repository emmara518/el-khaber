/**
 * Route screen: Technician Onboarding (T-B).
 *
 * Lives behind the technician-onboarding async chunk: the route file
 * lazy-loads this module, so the resume flow and the profile data
 * source are never pulled into the entry bundle.
 *
 * Stepped flow (info → specialty → appliances → services → areas →
 * review → submit → pending). Rejected/action_required techs arrive
 * with `?resume=1` and continue from their saved draft.
 */

import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import TechnicianOnboardingScreen from './technician-onboarding-screen';

import { ApiTechnicianProfileDataSource } from '@/features/technician/profile/api-technician-profile-data-source';
import {
  draftFromProfile,
  type TechnicianProfileDraft,
} from '@/features/technician/profile/technician-profile-types';


export default function TechnicianOnboardingRouteScreen() {
  const params = useLocalSearchParams<{ resume?: string }>();
  const [initialDraft, setInitialDraft] = useState<TechnicianProfileDraft | undefined>(undefined);
  const [ready, setReady] = useState(params.resume !== '1');

  useEffect(() => {
    if (params.resume !== '1') return;
    let cancelled = false;
    new ApiTechnicianProfileDataSource()
      .getProfile({ role: 'technician' })
      .then((profile) => {
        if (cancelled) return;
        setInitialDraft(draftFromProfile(profile));
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [params.resume]);

  if (!ready) return null;
  return <TechnicianOnboardingScreen initialDraft={initialDraft} />;
}

import TechnicianAccountScreen from '../../src/features/technician/account/technician-account-screen';

/**
 * Route entry: Technician account.
 * Contact editing (PATCH /me) and password rotation. Verification flags
 * remain read-only server state; password success logs out to /login.
 */
export default function TechnicianAccountRoute() {
  return <TechnicianAccountScreen />;
}

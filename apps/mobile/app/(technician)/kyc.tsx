import KycScreen from '../../src/features/kyc/kyc-screen';

/**
 * Route entry: Technician KYC. Renders the shared role-aware
 * verification flow (documents, upload, submit, review states).
 */
export default function TechnicianKycRoute() {
  return <KycScreen role="technician" />;
}

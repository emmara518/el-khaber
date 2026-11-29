import KycScreen from '../../src/features/kyc/kyc-screen';

/**
 * Route entry: Merchant KYC. Renders the shared role-aware verification
 * flow (documents, upload, submit, review states).
 */
export default function MerchantKycRoute() {
  return <KycScreen role="merchant" />;
}

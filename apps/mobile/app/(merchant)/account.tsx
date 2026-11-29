import MerchantAccountScreen from '../../src/features/merchant/account/merchant-account-screen';

/**
 * Route entry: Merchant Account (login identity + credentials).
 * Account phone/email go through PATCH /me; the store contact phone
 * remains on the merchant profile surface.
 */
export default function MerchantAccountRoute() {
  return <MerchantAccountScreen />;
}

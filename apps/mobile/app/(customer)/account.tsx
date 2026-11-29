import CustomerAccountScreen from '../../src/features/customer/account/customer-account-screen';

/**
 * Route entry: Customer Account.
 *
 * Presentation and data lifecycle live in the `customer/account` feature.
 * Rendered as a full-screen surface with its own AppHeader back action.
 */
export default function AccountRoute() {
  return <CustomerAccountScreen />;
}

'use strict';
/**
 * One-shot codemod: converts EL-KHABIR role route files to lazyScreen
 * wrappers (perf-remediation sprint 2026-12-02). Kept in scripts/ for
 * reproducibility; idempotent per-file (writes explicit content).
 */
const fs = require('fs');
const path = require('path');

const appDir = path.join(__dirname, '..', 'app');

/** spec: [relPath, routeComponentName, docComment, target, member|null, props|null] */
const routes = [
  // (merchant)
  ['(merchant)/index.tsx', 'MerchantHomeRoute',
    'Route entry: Merchant Home (M-A). Presentation lives in the\n * feature folder behind `useMerchantHomeViewModel` backed by the real\n * API adapter.\n * Products/messages/profile tabs remain explicit placeholders until\n * their assigned batches.',
    '@/features/merchant/home/merchant-home-screen', null, null],
  ['(merchant)/products.tsx', 'MerchantProductsRoute',
    'Route entry: Merchant Catalog (M-C) — display-only product list\n * behind `useMerchantProductsViewModel` backed by the real API adapter\n * (GET /merchant/products).',
    '@/features/merchant/products/screens', 'MerchantCatalogRouteScreen', null],
  ['(merchant)/products/new.tsx', 'NewProductRoute',
    'Route entry: Add Product (M-D) — create mode with shared session\n * source so created products appear in catalog/detail immediately.',
    '@/features/merchant/products/screens', 'NewProductRouteScreen', null],
  ['(merchant)/products/[id].tsx', 'MerchantProductDetailRoute',
    'Route entry: Merchant Product Details (M-C + M-D).\n * Typed product id; the screen owns a single data source + view-model\n * (no duplicate fetch at the route level).',
    '@/features/merchant/products/screens', 'MerchantProductDetailRouteScreen', null],
  ['(merchant)/products/[id]/edit.tsx', 'EditProductRoute',
    'Route entry: Edit Product (M-D) — edit mode prefilled from the\n * shared session source by typed product id; the id is preserved.\n * A missing/unknown id is an honest "not found" state — never an\n * empty form that would PATCH a non-existent product.',
    '@/features/merchant/products/screens', 'EditProductRouteScreen', null],
  ['(merchant)/onboarding.tsx', 'MerchantOnboardingRoute',
    'Route entry: Merchant Onboarding (M-B).\n * Stepped flow (identity → business → contact → review → submit →\n * pending). Rejected/action_required merchants arrive via the\n * update-data entry with `?resume=1` and continue with saved data.',
    '@/features/merchant/onboarding/merchant-onboarding-route-screen', null, null],
  ['(merchant)/account.tsx', 'MerchantAccountRoute',
    'Route entry: Merchant Account (login identity + credentials).\n * Account phone/email go through PATCH /me; the store contact phone\n * remains on the merchant profile surface.',
    '@/features/merchant/account/merchant-account-screen', null, null],
  ['(merchant)/kyc.tsx', 'MerchantKycRoute',
    'Route entry: Merchant KYC. Renders the shared role-aware verification\n * flow (documents, upload, submit, review states).',
    '@/features/kyc/kyc-screen', null, 'role="merchant"'],
  ['(merchant)/messages.tsx', 'MerchantMessagesRoute',
    'Route entry: Merchant Messages (product inquiry conversations).',
    '@/features/chat/message-screens', 'MerchantMessagesRouteScreen', null],
  ['(merchant)/notifications.tsx', 'MerchantNotificationsRoute',
    'Route entry: Merchant Notifications (real API-backed, shared view model).',
    '@/features/notifications/screens', 'MerchantNotificationsRouteScreen', null],
  ['(merchant)/profile.tsx', 'MerchantProfileRoute',
    'Route entry: Merchant Profile (M-B) — PUBLIC store-facing profile.\n * Verification state shows as a badge + status card with guidance;\n * rejected/action_required get an update-data entry into onboarding.\n * Account settings remain a separate route.',
    '@/features/merchant/profile/merchant-profile-screen', null, null],
  ['(merchant)/settings.tsx', 'MerchantSettingsRoute',
    'Route entry: Merchant Settings (M-B) — ACCOUNT settings\n * (profile entry, verification entry, onboarding entry,\n * notifications placeholder, support, logout).',
    '@/features/merchant/settings/merchant-settings-screen', null, null],
  ['(merchant)/subscription.tsx', 'MerchantSubscriptionRoute',
    'Route entry: Merchant subscription. Reuses the shared subscription\n * experience driven by the role-scoped merchant endpoints\n * (`/merchant/subscription/current`, `/merchant/subscription/payment`).',
    '@/features/subscriptions/subscription-screen', null, 'role="merchant"'],

  // (customer)
  ['(customer)/index.tsx', 'HomeRoute',
    'Route entry: Customer Home. The screen body lives in\n * `src/features/customer/home/customer-home-screen.tsx` and is\n * driven by the `useCustomerHomeViewModel` hook backed by the real API\n * adapter (`ApiCustomerHomeDataSource`).',
    '@/features/customer/home/customer-home-screen', null, null],
  ['(customer)/account.tsx', 'AccountRoute',
    'Route entry: Customer Account.\n * Presentation and data lifecycle live in the `customer/account` feature.\n * Rendered as a full-screen surface with its own AppHeader back action.',
    '@/features/customer/account/customer-account-screen', null, null],
  ['(customer)/favorites.tsx', 'CustomerFavoritesRoute',
    'Route entry: Customer Favorites (docs/04_UI_UX.md A10\n * bottom-navigation baseline). Lists the customer\'s saved technicians\n * and merchants with quick access back to discovery.',
    '@/features/favorites/favorites-screen', null, null],
  ['(customer)/find-technician.tsx', 'FindTechnicianRoute',
    'Route entry: Technician Search (Batch C).\n * Real discovery experience. Contract preserved: `?symptomId=` carries\n * the Fault Guide context (resolved through the existing Fault\n * Guide data boundary, appliance pre-filtered but editable).\n * General search works with no params.',
    '@/features/customer/discovery/technician-search-screen', null, null],
  ['(customer)/locations.tsx', 'LocationsRoute',
    'Route entry: Customer Locations.\n * Presentation and data lifecycle live in the `locations` feature folder.\n * `LocationsScreen` owns a full-screen Modal shell so the account journey\n * renders without the global bottom tab bar; back returns to the customer\n * profile when there is no navigation history.',
    '@/features/locations/locations-screen', null, null],
  ['(customer)/maintenance.tsx', 'MaintenanceRoute',
    'Route entry: Maintenance = Fault Guide (Batch B).\n * Full flow (appliance → symptom → result) lives in the feature\n * folder behind `useFaultGuideViewModel` + `faultGuideReducer`.',
    '@/features/customer/fault-guide/fault-guide-screen', null, null],
  ['(customer)/messages.tsx', 'MessagesRoute',
    'Route entry: Customer Messages (conversation list). The chat\n * dialog ships in Batch E against the same conversation ids.',
    '@/features/chat/message-screens', 'CustomerMessagesRouteScreen', null],
  ['(customer)/notifications.tsx', 'NotificationsRoute',
    'Route entry: Customer Notifications center (PHASE 9).\n * Real API-backed list with read / read-all; in-app only (no push).',
    '@/features/notifications/screens', 'CustomerNotificationsRouteScreen', null],
  ['(customer)/profile.tsx', 'ProfileRoute',
    'Route entry: Customer Profile. Presentation lives in the feature\n * folder behind the `useCustomerProfileViewModel` hook. Logout uses\n * the existing auth store; subscription rows are entry-only in this\n * phase (full logic ships later).',
    '@/features/customer/profile/customer-profile-screen', null, null],
  ['(customer)/request-service.tsx', 'RequestServiceRoute',
    'Route entry: Service Request (Batch D) — consumes the unchanged\n * Batch-C handoff contract (`?technicianId=&appliance=&symptomId=`)\n * and hosts the 7-step request form. Exiting abandons the draft\n * without creating anything.',
    '@/features/customer/service-request/service-request-route-screen', null, null],
  ['(customer)/requests.tsx', 'RequestsRoute',
    'Route entry: Customer Requests. Presentation lives in the feature\n * folder behind the `useCustomerRequestsViewModel` hook backed by the\n * real API adapter.',
    '@/features/customer/requests/customer-requests-screen', null, null],
  ['(customer)/store.tsx', 'CustomerStoreRoute',
    'Route entry: Customer Store (public product catalog).',
    '@/features/store/screens', 'StoreListRouteScreen', 'role="customer"'],
  ['(customer)/subscription.tsx', 'CustomerSubscriptionRoute',
    'Route entry: Customer subscription. Renders the shared role-parameterized\n * subscription experience (same component the merchant shell uses).',
    '@/features/subscriptions/subscription-screen', null, 'role="customer"'],
  ['(customer)/requests/[id].tsx', 'OrderTrackingRoute',
    'Route entry: Order Tracking (Batch E).\n * Typed request id; unknown ids render a safe missing state with\n * an exit to the requests list. Chat opens as a dialog over this\n * screen; completion + rating render inline for completed orders.',
    '@/features/customer/orders/order-tracking-route-screen', null, null],
  ['(customer)/store/[id].tsx', 'CustomerStoreProductRoute',
    'Route entry: Customer Store product detail.',
    '@/features/store/screens', 'StoreProductRouteScreen', 'role="customer"'],
  ['(customer)/technician/[id].tsx', 'TechnicianProfileRoute',
    'Route entry: Technician Profile (Batch C).\n * Dynamic id is typed (`useLocalSearchParams<{ id }>`) and unknown\n * ids render a safe missing-technician state with a back exit.\n * Context params (`appliance`, `symptomId`) survive for the\n * Batch-D service-request handoff.',
    '@/features/customer/discovery/technician-profile-screen', null, null],

  // (technician)
  ['(technician)/index.tsx', 'TechnicianHomeRoute',
    'Route entry: Technician Home (T-A). Presentation lives in the\n * feature folder behind `useTechnicianHomeViewModel` backed by the real\n * API adapter.',
    '@/features/technician/home/technician-home-screen', null, null],
  ['(technician)/account.tsx', 'TechnicianAccountRoute',
    'Route entry: Technician account.\n * Contact editing (PATCH /me) and password rotation. Verification flags\n * remain read-only server state; password success logs out to /login.',
    '@/features/technician/account/technician-account-screen', null, null],
  ['(technician)/active-service.tsx', 'ActiveServiceRoute',
    'Route entry: Technician Active Service (T-D).\n * Typed request id via `?id=`; shares the shared request session\n * source so list/detail/active transitions stay consistent. Terminal\n * states render without any mutation actions.',
    '@/features/technician/requests/screens', 'TechnicianActiveServiceRouteScreen', null],
  ['(technician)/kyc.tsx', 'TechnicianKycRoute',
    'Route entry: Technician KYC. Renders the shared role-aware\n * verification flow (documents, upload, submit, review states).',
    '@/features/kyc/kyc-screen', null, 'role="technician"'],
  ['(technician)/messages.tsx', 'TechnicianMessagesRoute',
    'Route entry: Technician Messages (T-G). Conversation list composed\n * from the technician\'s assigned requests; opening a row launches the\n * shared chat dialog in the technician role.',
    '@/features/chat/message-screens', 'TechnicianMessagesRouteScreen', null],
  ['(technician)/notifications.tsx', 'TechnicianNotificationsRoute',
    'Route entry: Technician Notifications (T-H). Real API-backed list via\n * the shared notifications view model/data source (role-agnostic).',
    '@/features/notifications/screens', 'TechnicianNotificationsRouteScreen', null],
  ['(technician)/onboarding.tsx', 'TechnicianOnboardingRoute',
    'Route entry: Technician Onboarding (T-B).\n * Stepped flow (info → specialty → appliances → services → areas →\n * review → submit → pending). Rejected/action_required techs arrive\n * with `?resume=1` and continue from their saved draft.',
    '@/features/technician/onboarding/technician-onboarding-route-screen', null, null],
  ['(technician)/orders.tsx', 'TechnicianOrdersRoute',
    'Route entry: Technician Requests list (T-C). Presentation lives\n * in the feature folder behind `useTechnicianRequestsViewModel`\n * backed by the real API adapter.',
    '@/features/technician/requests/screens', 'TechnicianRequestsRouteScreen', null],
  ['(technician)/orders/[id].tsx', 'TechnicianOrderDetailRoute',
    'Route entry: Technician Request Details (T-C).\n * Typed request id; unknown ids render a safe missing state with\n * an exit to the list. Accept/reject follow the documented policy\n * (pending→accepted, pending|accepted→cancelled).',
    '@/features/technician/requests/screens', 'TechnicianRequestDetailRouteScreen', null],
  ['(technician)/profile.tsx', 'TechnicianProfileRoute',
    'Route entry: Technician Profile (T-B).\n * Approved → view + edit; pending → status + read-only summary;\n * rejected/action_required → status + update-data entry into the\n * prefilled onboarding flow. Other tabs stay placeholders.',
    '@/features/technician/profile/technician-profile-route-screen', null, null],
  ['(technician)/reviews.tsx', 'TechnicianReviewsRoute',
    'Route entry: Technician Reviews (T-E). Presentation of received\n * ratings behind `useTechnicianReviewsViewModel` (mock today, real\n * API adapter later without touching this file).',
    '@/features/technician/reviews/technician-reviews-screen', null, null],
  ['(technician)/services.tsx', 'TechnicianServicesRoute',
    'Route entry: Technician Services (T-F). Attach/detach catalog\n * services through the real /technician/services endpoints.',
    '@/features/technician/services/technician-services-screen', null, null],
  ['(technician)/settings.tsx', 'TechnicianSettingsRoute',
    'Route entry: Technician Settings (T-E) — ACCOUNT SETTINGS\n * (profile edit entry, notifications entry, verification entry,\n * reviews entry, support, logout). The public profile remains a\n * separate screen.',
    '@/features/technician/settings/technician-settings-screen', null, null],
  ['(technician)/store.tsx', 'TechnicianStoreRoute',
    'Route entry: Technician Store (same public product catalog as Customer).',
    '@/features/store/screens', 'StoreListRouteScreen', 'role="technician"'],
  ['(technician)/subscription.tsx', 'TechnicianSubscriptionRoute',
    'Route entry: Technician subscription. Renders the shared role-parameterized\n * subscription experience (the same component the customer and merchant\n * shells use). Manual payment proof + renewal cancel are handled inside.',
    '@/features/subscriptions/subscription-screen', null, 'role="technician"'],
  ['(technician)/store/[id].tsx', 'TechnicianStoreProductRoute',
    'Route entry: Technician Store product detail.',
    '@/features/store/screens', 'StoreProductRouteScreen', 'role="technician"'],
];

function renderRoute([_rel, name, doc, target, member, props]) {
  const loader = member
    ? `lazyScreen(\n  () => import('${target}').then((m) => ({ default: m.${member} })),\n)`
    : `lazyScreen(() => import('${target}'))`;
  const element = props ? `<Screen ${props} />` : '<Screen />';
  return `import { lazyScreen } from '@/ui/lazy-screen';

const Screen = ${loader};

/**
 * ${doc}
 *
 * The screen implementation lives behind a lazy route chunk
 * (perf-remediation sprint 2026-12-02): this route file stays in the
 * entry bundle for the router table + static HTML shell, while the
 * feature module is fetched on first navigation to this route.
 */
export default function ${name}() {
  return ${element};
}
`;
}

let written = 0;
for (const spec of routes) {
  const file = path.join(appDir, ...spec[0].split('/'));
  if (!fs.existsSync(file)) {
    console.error('MISSING: ' + spec[0]);
    continue;
  }
  fs.writeFileSync(file, renderRoute(spec));
  written += 1;
}
console.log('rewrote ' + written + ' route files');

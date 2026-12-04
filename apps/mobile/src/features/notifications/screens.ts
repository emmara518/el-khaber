/**
 * Async chunk entry for the shared notifications area.
 *
 * The three role notifications routes lazy-import THIS module, so the
 * three role screens together with the shared `NotificationListScreen`
 * + notifications view model/data sources are emitted ONCE instead of
 * being duplicated into three separate route chunks.
 */

export { default as CustomerNotificationsRouteScreen } from '@/features/customer/notifications/notifications-screen';
export { default as MerchantNotificationsRouteScreen } from '@/features/merchant/notifications/merchant-notifications-screen';
export { default as TechnicianNotificationsRouteScreen } from '@/features/technician/notifications/technician-notifications-screen';

/**
 * Async chunk entry for the technician requests area (T-C list,
 * T-C detail, T-D active service).
 *
 * The three request routes lazy-import THIS module, so metro emits the
 * list, detail and active-service screens together with their shared
 * request policy / types / view models as ONE chunk instead of
 * duplicating the shared modules into three separate route chunks.
 */

export { default as TechnicianRequestsRouteScreen } from './technician-requests-screen';
export { default as TechnicianRequestDetailRouteScreen } from './technician-request-detail-route-screen';
export { default as TechnicianActiveServiceRouteScreen } from './technician-active-service-route-screen';

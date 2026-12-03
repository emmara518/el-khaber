/**
 * Async chunk entry for the shared store area (customer + technician
 * catalog and product detail).
 *
 * The four store routes lazy-import THIS module, so metro emits the
 * catalog and product screens together with their shared mapping /
 * components as ONE chunk instead of duplicating them into four
 * separate route chunks.
 */

export { default as StoreListRouteScreen } from './store-list-route-screen';
export { default as StoreProductRouteScreen } from './store-product-route-screen';

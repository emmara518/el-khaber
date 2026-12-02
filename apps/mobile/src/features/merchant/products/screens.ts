/**
 * Async chunk entry for the merchant products area (M-C catalog,
 * M-D create/detail/edit).
 *
 * The four product routes lazy-import THIS module, so metro emits the
 * catalog, detail and form screens together with their shared view
 * models / data source as ONE chunk instead of duplicating the shared
 * modules into four separate route chunks.
 */

export { default as MerchantCatalogRouteScreen } from './merchant-catalog-screen';
export { default as MerchantProductDetailRouteScreen } from './merchant-product-detail-route-screen';
export { default as NewProductRouteScreen } from './new-product-route-screen';
export { default as EditProductRouteScreen } from './edit-product-route-screen';

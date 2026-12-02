/**
 * Ambient module declarations for the deep React entries of the Vercel
 * RUM packages.
 *
 * Metro in Expo SDK 52 does not enable `unstable_enablePackageExports`,
 * so the documented `@vercel/analytics/react` subpath is not resolvable
 * there, and enabling exports globally would break the pinned
 * `@expo/vector-icons` deep imports (`exports: null` forbids subpaths).
 * The app therefore imports the version-pinned React entry files
 * directly (`@vercel/analytics/dist/react/index.js`), and the packages'
 * `typesVersions` catch-all maps every subpath to the main entry's
 * types — which do not carry the React components — so these
 * declarations restore the real component types for the two imports
 * used by the root layout. Revisit when the app upgrades past SDK 52.
 */

declare module '@vercel/analytics/dist/react/index.js' {
  export { Analytics, type AnalyticsProps } from '@vercel/analytics';
}

declare module '@vercel/speed-insights/dist/react/index.js' {
  export { SpeedInsights, type SpeedInsightsProps } from '@vercel/speed-insights';
}

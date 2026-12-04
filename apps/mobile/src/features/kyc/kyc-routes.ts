import type { Href } from 'expo-router';

/**
 * Typed-route bridge for the KYC destinations.
 *
 * Expo Router's generated route union (`app/.expo/types/router.d.ts`) is
 * refreshed by the dev server; these casts keep the settings links
 * typechecking in the meantime without weakening any other route.
 */
export const TECHNICIAN_KYC_HREF = '/(technician)/kyc' as unknown as Href;
export const MERCHANT_KYC_HREF = '/(merchant)/kyc' as unknown as Href;

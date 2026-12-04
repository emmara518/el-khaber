/**
 * Font loading for the native (iOS/Android) builds.
 *
 * Same contract as `./fonts.ts` (the web variant): critical families gate
 * the first paint, deferred families load async after mount. TTF assets
 * only — expo-font cannot load WOFF2 on native platforms.
 *
 * See `./fonts.ts` for the full perf-remediation rationale (2026-12-02).
 */

import { useFonts } from 'expo-font';

import AlexandriaBold from '../assets/fonts/Alexandria/Alexandria-Bold.ttf';
import AlexandriaExtraBold from '../assets/fonts/Alexandria/Alexandria-ExtraBold.ttf';
import AlexandriaMedium from '../assets/fonts/Alexandria/Alexandria-Medium.ttf';
import AlexandriaRegular from '../assets/fonts/Alexandria/Alexandria-Regular.ttf';
import AlexandriaSemiBold from '../assets/fonts/Alexandria/Alexandria-SemiBold.ttf';
import ArefRuqaaBold from '../assets/fonts/ArefRuqaa/ArefRuqaa-Bold.ttf';
import Feather from '../assets/fonts/icons/Feather.ttf';

/** Families that gate the first paint. */
export const criticalFonts = {
  'Alexandria-Regular': AlexandriaRegular,
  'Alexandria-Medium': AlexandriaMedium,
  'Alexandria-SemiBold': AlexandriaSemiBold,
  feather: Feather,
} as const;

/** Families that load async right after mount (never gate first paint). */
export const deferredFonts = {
  'Alexandria-Bold': AlexandriaBold,
  'Alexandria-ExtraBold': AlexandriaExtraBold,
  'ArefRuqaa-Bold': ArefRuqaaBold,
} as const;

/** Load the critical app fonts. Returns `{ loaded, error }`. */
export function useAppFonts(): { loaded: boolean; error: Error | null } {
  const [loaded, error] = useFonts(criticalFonts);
  return { loaded, error: error ?? null };
}

/** Load the deferred app fonts without blocking first paint. */
export function useDeferredAppFonts(): void {
  useFonts(deferredFonts);
}

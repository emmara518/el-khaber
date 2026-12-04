/**
 * Font loading for the web (static export) build.
 *
 * Registers the bundled OFL-1.1 families under the exact keys used by
 * `./typography`'s `fontFamily` map. Called once from the root layout.
 *
 * Web-specific decisions (perf-remediation sprint 2026-12-02):
 * - WOFF2 assets only. The TTFs stay in the repo for the native builds
 *   (`./fonts.native`); expo-font cannot load WOFF2 on iOS/Android.
 * - `font-display: swap` on every family: text paints in the platform
 *   fallback immediately and swaps once the font arrives — no blank text
 *   and no invisible-text period on slow connections.
 * - Critical vs deferred split. Only the families needed by the first
 *   paint (splash/onboarding body + labels, navigation icons) block the
 *   root layout; display weights (Bold/ExtraBold/ArefRuqaa) load async
 *   right after hydration and pop in with swap. The static export preloads
 *   only the critical families from the route HTML (see
 *   `scripts/inject-font-preloads.mjs`, which trims the deferred ones).
 * - Ionicons is NOT registered here: the full 432 KB icon font is replaced
 *   by a 2-glyph subset that `./social-icons` self-loads on mount, so the
 *   auth screens pay for it and nobody else does.
 *
 * The hook is resilient: if a critical font fails, `error` is surfaced and
 * the app renders with the platform fallback rather than getting stuck.
 *
 * See `./typography` for the Aref Graffiti licensing note.
 */

import { FontDisplay, useFonts } from 'expo-font';

import AlexandriaBoldWoff2 from '../assets/fonts/Alexandria/Alexandria-Bold.woff2';
import AlexandriaExtraBoldWoff2 from '../assets/fonts/Alexandria/Alexandria-ExtraBold.woff2';
import AlexandriaMediumWoff2 from '../assets/fonts/Alexandria/Alexandria-Medium.woff2';
import AlexandriaRegularWoff2 from '../assets/fonts/Alexandria/Alexandria-Regular.woff2';
import AlexandriaSemiBoldWoff2 from '../assets/fonts/Alexandria/Alexandria-SemiBold.woff2';
import ArefRuqaaBoldWoff2 from '../assets/fonts/ArefRuqaa/ArefRuqaa-Bold.woff2';
import FeatherWoff2 from '../assets/fonts/icons/Feather.woff2';

const swap = (uri: number) => ({ uri, display: FontDisplay.SWAP });

/** Families that gate the first paint (preloaded from the route HTML). */
export const criticalFonts = {
  'Alexandria-Regular': swap(AlexandriaRegularWoff2),
  'Alexandria-Medium': swap(AlexandriaMediumWoff2),
  'Alexandria-SemiBold': swap(AlexandriaSemiBoldWoff2),
  feather: swap(FeatherWoff2),
} as const;

/** Families that load async right after hydration (never gate first paint). */
export const deferredFonts = {
  'Alexandria-Bold': swap(AlexandriaBoldWoff2),
  'Alexandria-ExtraBold': swap(AlexandriaExtraBoldWoff2),
  'ArefRuqaa-Bold': swap(ArefRuqaaBoldWoff2),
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

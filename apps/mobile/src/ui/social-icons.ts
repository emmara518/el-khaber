/**
 * Social brand icon set (web) — the two Ionicons glyphs the app uses.
 *
 * The auth screens (Google / Facebook buttons) render `logo-google` and
 * `logo-facebook`. The full Ionicons font is 432 KB / 1285 glyphs for
 * those two glyphs; a committed subset keeps only them plus `.notdef`
 * (see `scripts/convert-fonts.py`) and self-loads on first mount of a
 * social button, so only the auth journey ever pays for it.
 *
 * Web loads the WOFF2 subset; native uses `./social-icons.native` (TTF).
 */

import createIconSet from '@expo/vector-icons/build/createIconSet';

import IoniconsSubsetWoff2 from '../assets/fonts/icons/Ionicons-subset.woff2';

const SOCIAL_GLYPH_MAP = {
  'logo-google': 0xecf6,
  'logo-facebook': 0xecee,
} as const;

const SocialBrandIcon = createIconSet(SOCIAL_GLYPH_MAP, 'ionicons', IoniconsSubsetWoff2);

export default SocialBrandIcon;

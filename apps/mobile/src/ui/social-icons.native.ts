/**
 * Social brand icon set (native iOS/Android).
 *
 * Same contract as `./social-icons.ts` (the web variant) but bound to the
 * TTF subset — expo-font cannot load WOFF2 on native platforms.
 */

import createIconSet from '@expo/vector-icons/build/createIconSet';

import IoniconsSubset from '../assets/fonts/icons/Ionicons-subset.ttf';

const SOCIAL_GLYPH_MAP = {
  'logo-google': 0xecf6,
  'logo-facebook': 0xecee,
} as const;

const SocialBrandIcon = createIconSet(SOCIAL_GLYPH_MAP, 'ionicons', IoniconsSubset);

export default SocialBrandIcon;

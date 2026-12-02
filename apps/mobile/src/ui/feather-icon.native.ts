/**
 * Feather icon set (native iOS/Android).
 *
 * Same contract as `./feather-icon.ts` (the web variant) but bound to the
 * TTF asset — expo-font cannot load WOFF2 on native platforms.
 */

import createIconSet from '@expo/vector-icons/build/createIconSet';

import Feather from '../assets/fonts/icons/Feather.ttf';

import { featherGlyphMap } from './feather-glyphmap';

const FeatherIcon = createIconSet(featherGlyphMap, 'feather', Feather);

export default FeatherIcon;

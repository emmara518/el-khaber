/**
 * Feather icon set (web).
 *
 * Local `createIconSet` binding instead of `@expo/vector-icons/Feather`:
 * the family module imports its own TTF copy from the pnpm virtual store,
 * which the static export emits under `assets/__node_modules/.pnpm/...` —
 * a dot-prefixed directory Vercel does not deploy, so those requests 404
 * on the deployed site (the reason the app keeps local copies of the icon
 * fonts at all). Binding the component to the app-local WOFF2 asset keeps
 * one source of truth and drops the duplicated 55 KB TTF emission.
 *
 * Web loads the WOFF2; native uses `./feather-icon.native` (TTF).
 */

import createIconSet from '@expo/vector-icons/build/createIconSet';

import FeatherWoff2 from '../assets/fonts/icons/Feather.woff2';

import { featherGlyphMap } from './feather-glyphmap';

const FeatherIcon = createIconSet(featherGlyphMap, 'feather', FeatherWoff2);

export default FeatherIcon;

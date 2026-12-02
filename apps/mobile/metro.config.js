/* eslint-disable @typescript-eslint/no-require-imports, no-undef */
/**
 * Metro configuration for @khabir/mobile.
 *
 * Extends the Expo defaults with one resolver change: `woff2` is an asset
 * extension. The perf-remediation sprint (2026-12-02) converts the bundled
 * text fonts to WOFF2 for the web export (see `scripts/convert-fonts.py`);
 * metro's default assetExts list only knows otf/ttf, so without this the
 * web build would try to parse the WOFF2 files as JavaScript sources.
 *
 * Everything else stays on the Expo defaults.
 */

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.assetExts.push('woff2');

module.exports = config;

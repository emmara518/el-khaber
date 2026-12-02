#!/usr/bin/env node
/**
 * Trims the deferred font preloads out of the static export HTML.
 *
 * The static export SSRs `@font-face` rules AND a `<link rel="preload">`
 * for every family registered through `useFonts` (expo-font's web server
 * context emits one per loaded family). Only the critical first-paint
 * families should be preloaded — the deferred display weights
 * (Bold / ExtraBold / ArefRuqaa) are fetched on demand by the browser
 * under `font-display: swap` the moment text that uses them renders, so
 * preloading them just adds ~180 KB of competing requests on the critical
 * path of every route.
 *
 * The `@font-face` rules themselves are kept for every family: they are
 * inert until text references them and they let the browser start the
 * fetch before the JS bundle finishes executing.
 *
 * Critical families (keep preloading) — see `src/ui/fonts.ts`:
 *   Alexandria-Regular, Alexandria-Medium, Alexandria-SemiBold, feather.
 * Deferred families (preload trimmed):
 *   Alexandria-Bold, Alexandria-ExtraBold, ArefRuqaa-Bold.
 */

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(here, '..', 'dist-web');

const DEFERRED_FONT_FILENAMES = [
  'Alexandria-Bold',
  'Alexandria-ExtraBold',
  'ArefRuqaa-Bold',
];

function htmlFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      found.push(...htmlFiles(full));
    } else if (entry.endsWith('.html')) {
      found.push(full);
    }
  }
  return found;
}

const preloadPattern =
  /<link\s+rel="preload"\s+href="([^"]+)"\s+as="font"[^>]*\/>/g;

let files = 0;
let removed = 0;
for (const file of htmlFiles(outputDir)) {
  const html = readFileSync(file, 'utf8');
  let touched = false;
  const next = html.replace(preloadPattern, (match, href) => {
    const isDeferred = DEFERRED_FONT_FILENAMES.some((name) =>
      href.includes(`/${name}.`),
    );
    if (isDeferred) {
      touched = true;
      removed += 1;
      return '';
    }
    return match;
  });
  if (touched) {
    writeFileSync(file, next);
    files += 1;
  }
}

process.stdout.write(
  `[trim-font-preloads] removed ${removed} deferred preload tag(s) from ${files} html file(s)\n`,
);

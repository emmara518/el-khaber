# @khabir/mobile

Expo + React Native mobile app for الخبير. Single multi-role app for `customer`, `technician`, and `merchant`. RTL-first. Uses Expo Router for file-based navigation.

## Scripts

| Command | Purpose |
| --- | --- |
| `pnpm --filter @khabir/mobile dev` | Start Expo dev server |
| `pnpm --filter @khabir/mobile ios` | iOS simulator |
| `pnpm --filter @khabir/mobile android` | Android emulator |
| `pnpm --filter @khabir/mobile web` | Web bundle |
| `pnpm --filter @khabir/mobile build` | Export for distribution |
| `pnpm --filter @khabir/mobile typecheck` | TypeScript check |
| `pnpm --filter @khabir/mobile lint` | ESLint |

## Structure

- `app/` — Expo Router file-based routes
- `app/_layout.tsx` — root layout (RTL stack)
- `app/index.tsx` — bootstrap screen

Product screens are added in later tasks per `docs/02_PRODUCT.md` and `docs/03_USER_FLOWS.md`.

## Web export & deep links

`pnpm --filter @khabir/mobile export:web` emits the static SPA into `dist-web/`
and post-processes it:

- `scripts/strip-sitemap.mjs` — removes the dev-only `/_sitemap` artifact.
- `scripts/trim-font-preloads.mjs` — keeps `<link rel="preload">` only for the
  critical first-paint WOFF2 fonts; the deferred display weights load on demand
  under `font-display: swap` (see `src/ui/fonts.ts`).

Deep links: the static export only emits HTML for DECLARED routes, so every
deploy mode MUST serve a SPA fallback for unmatched paths. Both supported
configs do:

- This repo's `vercel.json` (mobile project build): `routes` ends with
  `{ "src": "/(.*)", "dest": "/index.html" }` AFTER the filesystem handle, so
  unmatched paths (e.g. `/home`, dynamic request deep links) serve the app
  instead of a server 404.
- The deploy-staging `vercel.json` pattern (used for the `el-khabir-uat`
  static deploy; lives in the deploy staging dir, not this repo) achieves the
  same with `rewrites: [{ "source": "/(.*)", "destination": "/index.html" }]`.
  Keep that rewrite when regenerating that config — without it, deep links
  404 before the SPA router runs.

`/home` is a declared compatibility route (`app/home.tsx`) that redirects to
`/` where the root auth gate resolves the role home.

Route code splitting: role route files stay synchronous (router table +
per-route HTML shells) while screen implementations load as async chunks via
`src/ui/lazy-screen.tsx`. Metro in SDK 52 emits one entry bundle for web and
only splits on dynamic `import()` of modules reachable exclusively through the
loader — see `scripts/lazy-route-codemod.cjs` for the applied pattern.

Real-user monitoring: `@vercel/analytics` + `@vercel/speed-insights` are wired
in the root layout (web + production only, free tier). They mount client-side
and activate on the next Vercel deploy; no local/dev beaconing.


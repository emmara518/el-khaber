import { defineConfig } from 'vitest/config';

/**
 * vitest config for the NestJS API.
 *
 * The e2e tests import the **compiled** NestJS application from
 * `apps/api/dist` (see test/auth.e2e.spec.ts). This sidesteps the
 * TypeScript decorator-metadata issue that vitest's default esbuild
 * transformer has with raw NestJS sources. The unit tests (password,
 * token, policy, validation) exercise pure logic that has no
 * decorator metadata and run fine under the default transformer.
 */

// Belt-and-braces DB-safety (evaluated BEFORE any env-file loading):
// Vite's env loader never overrides variables that already exist on
// process.env, so pinning clearly-test-only values here guarantees the
// e2e DB-safety guard passes even if .env loading is (re)introduced.
// The guard itself remains active and will still fail the suite if a
// real Supabase URL ever wins.
process.env['DATABASE_URL'] = 'postgresql://test/test';
process.env['DIRECT_URL'] = 'postgresql://test/test';

export default defineConfig({
  // Never load .env files for tests; test values are set explicitly in
  // the config above and inside the spec files.
  envDir: false,
  test: {
    globals: false,
    environment: 'node',
    // Mirror CI's reference seed so the suite does not depend on the order
    // in which another database-touching suite left the shared test DB.
    globalSetup: './test/global-setup.ts',
    include: ['test/**/*.spec.ts', 'src/**/*.spec.ts'],
    // The real-HTTP E2E suite (Task 10N) requires the isolated khabir_test
    // database (Docker) and has its own config + fail-closed guard. It is
    // excluded here so the default suite never depends on that environment.
    exclude: ['**/node_modules/**', '**/dist/**', 'test/http-e2e/**'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Integration specs use the isolated TEST_DATABASE_URL (disposable
    // PostgreSQL). Spec files run sequentially to bound connections; the
    // resolver additionally rejects shared/Supabase hosts and fails closed
    // in CI when TEST_DATABASE_URL is missing.
    fileParallelism: false,
  },
  resolve: {
    alias: {
      '@': new URL('./src/', import.meta.url).pathname,
    },
  },
});

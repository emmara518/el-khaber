/** One-off marker + verification for the shared khabir_test container (favorites agent). */
const { PrismaClient } = require('@prisma/client');

const URL = 'postgresql://khabir:khabir@localhost:5433/khabir_test?schema=public';
const p = new PrismaClient({ datasources: { db: { url: URL } } });

(async () => {
  await p.$executeRawUnsafe(
    'CREATE TABLE IF NOT EXISTS test_environment_marker (token text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now())',
  );
  await p.$executeRawUnsafe(
    "INSERT INTO test_environment_marker (token) VALUES ('khabir-test') ON CONFLICT (token) DO NOTHING",
  );
  const marker = await p.$queryRawUnsafe('SELECT token FROM test_environment_marker');
  console.log('marker ok:', JSON.stringify(marker));
  const fav = await p.$queryRawUnsafe(
    "SELECT tablename FROM pg_tables WHERE tablename = 'favorites'",
  );
  console.log('favorites table:', JSON.stringify(fav));
  await p.$disconnect();
})().catch((err) => {
  console.error('FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});

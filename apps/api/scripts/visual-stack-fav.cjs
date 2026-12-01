/**
 * Local visual-verification stack (favorites agent):
 * starts the COMPILED API (dist) against the disposable khabir_test
 * database on port 3010, seeds a verified technician + a customer with
 * favorites through the real HTTP surface, then keeps running so the
 * locally-built web app can be inspected against real data.
 *
 * Development-only. Never touches production or the shared dev DB.
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const http = require('node:http');

const API_DIR = path.resolve(__dirname, '..');
const TEST_DB = 'postgresql://khabir:khabir@localhost:5433/khabir_test?schema=public';
const BASE = 'http://127.0.0.1:3010/api/v1';
const EMAIL = 'visual-customer@example.com';
const PASSWORD = 'visualpass123';

const env = {
  ...process.env,
  NODE_ENV: 'development',
  PORT: '3010',
  API_GLOBAL_PREFIX: 'api/v1',
  DATABASE_URL: TEST_DB,
  DIRECT_URL: TEST_DB,
  CORS_ORIGINS:
    'http://localhost:4173,http://127.0.0.1:4173,http://localhost:4174,http://127.0.0.1:4174,http://localhost:8090,http://127.0.0.1:8090',
  JWT_ACCESS_SECRET: 'visual-access-secret-visual-access-32',
  JWT_ACCESS_TTL: '900',
  JWT_REFRESH_TTL: '2592000',
  JWT_ISSUER: 'khabir-api',
  JWT_AUDIENCE: 'khabir',
  ADMIN_JWT_ACCESS_SECRET: 'visual-admin-secret-visual-admin-32',
  JWT_REFRESH_SECRET: 'visual-refresh-secret-visual-refresh32',
  ADMIN_JWT_ISSUER: 'khabir-admin-api',
  ADMIN_JWT_AUDIENCE: 'khabir-admin',
  RATE_LIMIT_TTL: '60',
  RATE_LIMIT_MAX: '100000',
  AUTH_RATE_LIMIT_MAX: '100000',
};

function request(method, p, body, token) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const req = http.request(
      `${BASE}${p}`,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
      (res) => {
        let chunks = '';
        res.on('data', (c) => (chunks += c));
        res.on('end', () => resolve({ status: res.statusCode, body: chunks }));
      },
    );
    req.on('error', reject);
    if (data !== null) req.write(data);
    req.end();
  });
}

async function waitForApi(attempts = 30) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const res = await request('GET', '/health');
      if (res.status === 200) return true;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

async function main() {
  const child = spawn('node', ['dist/main.js'], { cwd: API_DIR, env, stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 0));

  const up = await waitForApi();
  if (!up) {
    console.error('[visual] API did not become healthy');
    process.exit(1);
  }
  console.log('[visual] API healthy on', BASE);

  // Seed through the REAL HTTP surface: register customer → verify technician in the
  // disposable test DB → add two favorites via POST /favorites.
  let reg = await request('POST', '/auth/register', { role: 'customer', email: EMAIL, password: PASSWORD });
  if (reg.status === 201 || reg.status === 409) {
    const login = await request('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
    if (login.status !== 200) {
      console.error('[visual] login failed', login.status, login.body);
      process.exit(1);
    }
    const token = JSON.parse(login.body).data.accessToken;

    // A verified technician with services + rating for the summary card.
    const { PrismaClient } = require('@prisma/client');
    const prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
    const techUser = await prisma.user.upsert({
      where: { email: 'visual-tech@example.com' },
      update: {},
      create: {
        email: 'visual-tech@example.com',
        passwordHash: '$2b$10$visualplaceholderhashvisualplaceholderhashvisualplaceholder',
        role: 'technician',
        status: 'active',
      },
    });
    let techProfile = await prisma.technicianProfile.findFirst({
      where: { userId: techUser.id },
    });
    if (techProfile === null) {
      techProfile = await prisma.technicianProfile.create({
        data: {
          userId: techUser.id,
          displayName: 'فني الغسالات المعتمد',
          bio: 'خبرة 8 سنوات في صيانة الغسالات والثلاجات.',
          avatarUrl: null,
          verificationStatus: 'verified',
          experienceYears: 8,
          completedServicesCount: 214,
          ratingAverage: 4.6,
          ratingCount: 57,
          availabilityStatus: 'available',
        },
      });
    }
    const service = await prisma.service.findFirst({ where: { isActive: true } });
    if (service !== null) {
      await prisma.technicianService.create({
        data: { technicianId: techProfile.id, serviceId: service.id, isActive: true },
      }).catch(() => undefined); // already attached on re-runs
    }
    const merchantUser = await prisma.user.upsert({
      where: { email: 'visual-merchant@example.com' },
      update: {},
      create: {
        email: 'visual-merchant@example.com',
        passwordHash: '$2b$10$visualplaceholderhashvisualplaceholderhashvisualplaceholder',
        role: 'merchant',
        status: 'active',
      },
    });
    let merchant = await prisma.merchantProfile.findFirst({ where: { userId: merchantUser.id } });
    if (merchant === null) {
      merchant = await prisma.merchantProfile.create({
        data: { userId: merchantUser.id, businessName: 'متجر قطع الغسالات الأصلية', verificationStatus: 'verified' },
      });
    }
    await prisma.$disconnect();

    await request('POST', '/favorites', { technician_id: techProfile.id }, token).catch(() => undefined);
    await request('POST', '/favorites', { merchant_id: merchant.id }, token).catch(() => undefined);
    const list = await request('GET', '/favorites', undefined, token);
    console.log('[visual] favorites list:', list.status, list.body.slice(0, 400));
    console.log('[visual] login with:', EMAIL, '/', PASSWORD);
  } else {
    console.error('[visual] register failed', reg.status, reg.body);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[visual] failed:', err);
  process.exit(1);
});

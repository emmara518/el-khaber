/**
 * Centralized configuration. Reads environment variables once and exposes
 * a strongly-typed config object. Throws on startup if required values are
 * missing or malformed — fail-fast principle per docs/05_TECH_ARCHITECTURE.md §18.
 *
 * No secret values may be hard-coded. All secrets are sourced from the
 * process environment per docs/10_ENGINEERING_RULES.md §19, §24.
 */

function requireString(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function readString(name: string, fallback: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  return value.trim();
}

function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const n = Number.parseInt(raw, 10);
  // Strict integer check: parseInt('1.5') silently truncates to 1 — a
  // misconfigured value like that must be fatal, not silently coerced.
  if (Number.isNaN(n) || n < 0 || !Number.isInteger(n) || n.toString() !== raw.trim()) {
    throw new Error(`Invalid number for ${name}: ${raw}`);
  }
  return n;
}

function readList(name: string): string[] {
  return readString(name, '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export interface AppConfig {
  readonly env: 'development' | 'test' | 'production';
  readonly port: number;
  readonly globalPrefix: string;
  readonly corsOrigins: readonly string[];
  readonly databaseUrl: string;
  readonly directUrl: string;
  /**
   * Express `trust proxy` hop count (numeric semantics: trust the socket
   * chain only up to `this` many hops, i.e. `i < hops` in proxy-addr).
   * AUD-007 (S-2): the API sits behind the Vercel edge, which overwrites
   * `X-Forwarded-For` with the client address it observed (client-supplied
   * entries are not forwarded). One trusted hop therefore makes `req.ip`
   * the real client address, and a forged entry further left can never win.
   * Defaults: production 1 hop, otherwise 0 (no proxy). Set explicitly via
   * TRUST_PROXY_HOPS; a malformed value is fatal (fail-closed).
   */
  readonly trustProxyHops: number;
  readonly auth: {
    readonly accessSecret: string;
    readonly accessTtlSeconds: number;
    readonly refreshTtlSeconds: number;
    readonly issuer: string;
    readonly audience: string;
  };
  readonly adminAuth: {
    readonly accessSecret: string;
    readonly accessTtlSeconds: number;
    readonly refreshTtlSeconds: number;
    readonly issuer: string;
    readonly audience: string;
  };
  readonly rateLimit: {
    readonly ttlSeconds: number;
    readonly max: number;
    readonly authMax: number;
    /** Failed logins allowed per source IP within the IP window. */
    readonly loginIpMax: number;
    readonly loginIpTtlSeconds: number;
    /** Failed logins allowed per account within the user window. */
    readonly loginUserMax: number;
    readonly loginUserTtlSeconds: number;
  };
  readonly identity: {
    /** Failed logins per (identifier, ip) before a temporary lock. */
    readonly maxFailedLogins: number;
    /** Temporary lock duration in seconds; locks always auto-expire. */
    readonly failureLockSeconds: number;
  };
}

let cached: AppConfig | undefined;

export function getConfig(): AppConfig {
  if (cached) {
    return cached;
  }

  const rawEnv = readString('NODE_ENV', 'development');
  if (rawEnv !== 'development' && rawEnv !== 'test' && rawEnv !== 'production') {
    throw new Error(
      `Invalid NODE_ENV: ${rawEnv} (expected development, test, or production)`,
    );
  }
  const env = rawEnv as AppConfig['env'];
  const accessSecret = requireString('JWT_ACCESS_SECRET');
  const adminAccessSecret = requireString('ADMIN_JWT_ACCESS_SECRET');
  const JWT_SECRET_MIN_LENGTH = 32;
  if (accessSecret.length < JWT_SECRET_MIN_LENGTH) {
    throw new Error(
      `JWT_ACCESS_SECRET must be at least ${String(JWT_SECRET_MIN_LENGTH)} characters.`,
    );
  }
  if (adminAccessSecret.length < JWT_SECRET_MIN_LENGTH) {
    throw new Error(
      `ADMIN_JWT_ACCESS_SECRET must be at least ${String(JWT_SECRET_MIN_LENGTH)} characters.`,
    );
  }
  if (accessSecret === adminAccessSecret) {
    throw new Error('JWT_ACCESS_SECRET and ADMIN_JWT_ACCESS_SECRET must differ');
  }
  if (env === 'production') {
    for (const [name, secret] of [
      ['JWT_ACCESS_SECRET', accessSecret],
      ['ADMIN_JWT_ACCESS_SECRET', adminAccessSecret],
    ] as const) {
      if (/replace-me|change-me|placeholder/i.test(secret)) {
        throw new Error(`${name} still contains a template placeholder`);
      }
    }
  }

  cached = {
    env,
    port: readNumber('PORT', 3000),
    globalPrefix: readString('API_GLOBAL_PREFIX', 'api/v1'),
    corsOrigins: readList('CORS_ORIGINS'),
    databaseUrl: requireString('DATABASE_URL'),    // Prisma requires DIRECT_URL for migrations/DDL even though the pooled
    // DATABASE_URL serves runtime traffic. Fail fast here instead of
    // surfacing a cryptic Prisma error later.
    directUrl: requireString('DIRECT_URL'),
    // AUD-007: 1 hop behind the Vercel edge in production, 0 (direct,
    // e.g. local/supertest) elsewhere. readNumber throws on a malformed
    // value — fail-closed.
    trustProxyHops: readNumber('TRUST_PROXY_HOPS', env === 'production' ? 1 : 0),
    auth: {
      accessSecret,
      accessTtlSeconds: readNumber('JWT_ACCESS_TTL', 900),
      refreshTtlSeconds: readNumber('JWT_REFRESH_TTL', 60 * 60 * 24 * 30),
      issuer: readString('JWT_ISSUER', 'khabir-api'),
      audience: readString('JWT_AUDIENCE', 'khabir'),
    },
    adminAuth: {
      accessSecret: adminAccessSecret,
      accessTtlSeconds: readNumber('ADMIN_JWT_ACCESS_TTL', 900),
      refreshTtlSeconds: readNumber('ADMIN_JWT_REFRESH_TTL', 60 * 60 * 24 * 30),
      issuer: readString('ADMIN_JWT_ISSUER', 'khabir-admin-api'),
      audience: readString('ADMIN_JWT_AUDIENCE', 'khabir-admin'),
    },
    rateLimit: {
      ttlSeconds: readNumber('RATE_LIMIT_TTL', 60),
      // General request budget per IP per instance (V2.1 default: 120/min).
      max: readNumber('RATE_LIMIT_MAX', 120),
      // Brute-force budget for auth endpoints (login/register/refresh/reset).
      authMax: readNumber('AUTH_RATE_LIMIT_MAX', 10),
      // Layered failed-login protection: one IP cannot burn an account's
      // budget, and one account cannot be brute-forced across many IPs.
      loginIpMax: readNumber('AUTH_LOGIN_IP_MAX', 5),
      loginIpTtlSeconds: readNumber('AUTH_LOGIN_IP_TTL', 900),
      loginUserMax: readNumber('AUTH_LOGIN_USER_MAX', 20),
      loginUserTtlSeconds: readNumber('AUTH_LOGIN_USER_TTL', 3600),
    },
    identity: {
      // Provisional defaults pending CTO ratification (Task 10D §6):
      // no thresholds were documented anywhere.
      maxFailedLogins: readNumber('AUTH_MAX_FAILED_LOGINS', 5),
      failureLockSeconds: readNumber('AUTH_FAILURE_LOCK_SECONDS', 900),
    },
  };

  return cached;
}

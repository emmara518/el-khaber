/** @type {import('next').NextConfig} */
const env = typeof globalThis.process !== 'undefined' ? globalThis.process.env : {};
const apiOrigin = env.API_PROXY_ORIGIN ?? env.NEXT_PUBLIC_API_URL;
const proxyOrigin =
  typeof apiOrigin === 'string' && /^https?:\/\//u.test(apiOrigin)
    ? apiOrigin.replace(/\/$/u, '')
    : null;

function originOf(value) {
  if (typeof value !== 'string' || !/^https?:\/\//u.test(value)) return null;
  try {
    return new globalThis.URL(value).origin;
  } catch {
    return null;
  }
}

const isDev = env.NODE_ENV !== 'production';
const browserApiOrigin = originOf(apiOrigin);

/**
 * The admin console is an authenticated HTML surface: it must not be
 * framed (clickjacking on the login/MFA flow), and it should have a CSP
 * even though the API is JSON-only. Next.js ships inline bootstrap/RSC
 * scripts, so 'unsafe-inline' is required for script-src until a nonce
 * pipeline replaces it; 'unsafe-eval' and ws: are development-only (HMR).
 */
const scriptSrc = ["'self'", "'unsafe-inline'", ...(isDev ? ["'unsafe-eval'"] : [])];
const connectSrc = [
  "'self'",
  ...(browserApiOrigin === null ? [] : [browserApiOrigin]),
  ...(isDev ? ['ws:', 'wss:'] : []),
];
const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  `script-src ${scriptSrc.join(' ')}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src ${connectSrc.join(' ')}`,
  "media-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join('; ');

export const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: contentSecurityPolicy },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Permissions-Policy', value: 'geolocation=(), microphone=(), camera=(), payment=(), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@khabir/ui-tokens', '@khabir/shared-types', '@khabir/shared-validation'],
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }];
  },
  async rewrites() {
    if (proxyOrigin === null) return [];
    return [
      {
        source: '/api/v1/:path*',
        destination: `${proxyOrigin}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;

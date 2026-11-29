/** @type {import('next').NextConfig} */
const env = typeof globalThis.process !== 'undefined' ? globalThis.process.env : {};
const apiOrigin = env.API_PROXY_ORIGIN ?? env.NEXT_PUBLIC_API_URL;
const proxyOrigin =
  typeof apiOrigin === 'string' && /^https?:\/\//u.test(apiOrigin)
    ? apiOrigin.replace(/\/$/u, '')
    : null;

const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@khabir/ui-tokens', '@khabir/shared-types', '@khabir/shared-validation'],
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

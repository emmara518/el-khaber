import { describe, expect, it, vi } from 'vitest';

/**
 * Regression lock for the Admin HTML-surface hardening added in the GO
 * closure security gate. The headers are declared in next.config.mjs, so
 * this test exercises the real config object Next consumes at build time.
 */
describe('admin security headers', () => {
  it('applies CSP + anti-framing headers to every route in production', async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    try {
      const mod = await import('../../next.config.mjs');
      expect(mod.default.poweredByHeader).toBe(false);
      const rules = await mod.default.headers?.();
      expect(rules).toHaveLength(1);
      expect(rules?.[0]?.source).toBe('/:path*');

      const byKey = new Map((rules?.[0]?.headers ?? []).map((h) => [h.key, h.value]));
      const csp = byKey.get('Content-Security-Policy') ?? '';

      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("base-uri 'self'");
      expect(csp).toContain("form-action 'self'");
      expect(csp).not.toContain("'unsafe-eval'");
      expect(csp).not.toContain('ws:');

      expect(byKey.get('X-Frame-Options')).toBe('DENY');
      expect(byKey.get('X-Content-Type-Options')).toBe('nosniff');
      expect(byKey.get('Referrer-Policy')).toBe('no-referrer');
      expect(byKey.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
      expect(byKey.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
      expect(byKey.get('Permissions-Policy')).toContain('camera=()');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

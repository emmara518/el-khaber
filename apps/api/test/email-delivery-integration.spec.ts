import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { HttpPasswordResetDelivery } from '../src/auth/http-password-reset-delivery';

// The API issues 48-byte base64url tokens (64 chars). Use that exact shape in
// the contract fixture so a weaker test token cannot hide a payload mismatch.
const VERIFY_TOKEN = 'AbC123_-'.repeat(8);
const RESET_TOKEN = 'XyZ789_-'.repeat(8);
const FAIL_TOKEN = 'QqWwEeRr'.repeat(8);

interface Captured {
  authorization: string | undefined;
  contentType: string | undefined;
  body: {
    purpose: string;
    contact: { email?: string; phone?: string };
    token: string;
  };
}

let server: ReturnType<typeof createServer>;
let url = '';
let requests: Captured[] = [];
let status = 202;

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void readBody(req).then((body) => {
      requests.push({
        authorization: req.headers.authorization,
        contentType: req.headers['content-type'],
        body: JSON.parse(body) as Captured['body'],
      });
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end('{}');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Failed to bind test webhook');
  }
  url = `http://127.0.0.1:${String(address.port)}/deliver`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

beforeEach(() => {
  requests = [];
  status = 202;
});

describe('HTTP email delivery webhook', () => {
  it('uses API-shaped 64-char base64url tokens in the contract fixture', () => {
    for (const token of [VERIFY_TOKEN, RESET_TOKEN, FAIL_TOKEN]) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{64}$/u);
    }
  });

  it('sends signup email verification with bearer auth and no extra fields', async () => {
    const adapter = new HttpPasswordResetDelivery(url, 'test-bearer-token');
    await adapter.sendEmailVerification({
      contact: { email: 'verify@example.com' },
      rawToken: VERIFY_TOKEN,
    });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toEqual({
      authorization: 'Bearer test-bearer-token',
      contentType: 'application/json',
      body: {
        purpose: 'email_verification',
        contact: { email: 'verify@example.com' },
        token: VERIFY_TOKEN,
      },
    });
  });

  it('sends password reset with the contact channel and token', async () => {
    const adapter = new HttpPasswordResetDelivery(url, null);
    await adapter.sendPasswordReset({
      contact: { email: 'reset@example.com', phone: '+201000000000' },
      rawToken: RESET_TOKEN,
    });
    expect(requests[0]?.authorization).toBeUndefined();
    expect(requests[0]?.body).toEqual({
      purpose: 'password_reset',
      contact: { email: 'reset@example.com', phone: '+201000000000' },
      token: RESET_TOKEN,
    });
  });

  it('fails closed on a non-2xx provider response without exposing the token', async () => {
    status = 503;
    const adapter = new HttpPasswordResetDelivery(url, 'test-bearer-token');
    const error = await adapter
      .sendEmailVerification({
        contact: { email: 'verify@example.com' },
        rawToken: FAIL_TOKEN,
      })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('503');
    expect((error as Error).message).not.toContain(FAIL_TOKEN);
  });
});

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');

const worker = require('../dist-test/index.js').default;

const TOKEN = 'tok';
const TOKEN_VAL = 'aBcD1234efGh5678ijKl';

function env(over = {}) {
  return {
    WORKER_AUTH_TOKEN: TOKEN,
    RESET_WEB_ORIGIN: 'https://el-khabir-uat.vercel.app',
    EMAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 'rk',
    RESEND_FROM_EMAIL: 'no-reply@khabir.dev',
    ...over,
  };
}

function mailjetEnv(over = {}) {
  return {
    WORKER_AUTH_TOKEN: TOKEN,
    AUTH_WEB_ORIGIN: 'https://el-khabir-uat.vercel.app',
    EMAIL_PROVIDER: 'mailjet',
    MAILJET_API_KEY: 'mj-public-key',
    MAILJET_API_SECRET: 'mj-private-key',
    MAILJET_FROM_EMAIL: 'emmara518@gmail.com',
    MAILJET_FROM_NAME: 'الخبير',
    ...over,
  };
}

function mkreq(body, { method = 'POST', auth = `Bearer ${TOKEN}`, path = '/' } = {}) {
  const headers = {};
  if (auth !== null) headers['authorization'] = auth;
  const withBody = method === 'POST' || method === 'PUT' || method === 'PATCH';
  return new Request(`https://worker.example${path}`, {
    method,
    headers,
    body: withBody ? body : undefined,
  });
}

const emailBody = JSON.stringify({
  purpose: 'password_reset',
  contact: { email: 'u@example.com' },
  token: TOKEN_VAL,
});

const verifyBody = JSON.stringify({
  purpose: 'email_verification',
  contact: { email: 'u@example.com' },
  token: TOKEN_VAL,
});

let savedFetch;
let savedLog;
let logs;

beforeEach(() => {
  savedFetch = globalThis.fetch;
  savedLog = console.log;
  logs = [];
  console.log = (...a) => logs.push(a.join(' '));
});

afterEach(() => {
  globalThis.fetch = savedFetch;
  console.log = savedLog;
});

test('email request → 200 with exactly one Resend call', async () => {
  let calls = 0;
  let sent = null;
  globalThis.fetch = async (_url, init) => {
    calls += 1;
    sent = JSON.parse(init.body);
    return new Response(null, { status: 200 });
  };
  const res = await worker.fetch(mkreq(emailBody), env());
  assert.equal(res.status, 200);
  assert.equal(calls, 1);
  assert.deepEqual(sent.to, ['u@example.com']);
});

test('dual contact → email only (one call, to the email)', async () => {
  let calls = 0;
  let sent = null;
  globalThis.fetch = async (_url, init) => {
    calls += 1;
    sent = JSON.parse(init.body);
    return new Response(null, { status: 200 });
  };
  const body = JSON.stringify({
    purpose: 'password_reset',
    contact: { email: 'u@example.com', phone: '+201012345678' },
    token: TOKEN_VAL,
  });
  const res = await worker.fetch(mkreq(body), env());
  assert.equal(res.status, 200);
  assert.equal(calls, 1);
  assert.deepEqual(sent.to, ['u@example.com']);
});

test('phone-only → 422 unsupported and NO provider call (SMS deferred)', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(null, { status: 200 });
  };
  const body = JSON.stringify({
    purpose: 'password_reset',
    contact: { phone: '+201012345678' },
    token: TOKEN_VAL,
  });
  const res = await worker.fetch(mkreq(body), env());
  assert.equal(res.status, 422);
  assert.equal(calls, 0);
});

test('invalid worker auth → 401 (no provider call)', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(null, { status: 200 });
  };
  const bad = await worker.fetch(mkreq(emailBody, { auth: 'Bearer wrong' }), env());
  assert.equal(bad.status, 401);
  const missing = await worker.fetch(mkreq(emailBody, { auth: null }), env());
  assert.equal(missing.status, 401);
  assert.equal(calls, 0);
});

test('malformed body → 400', async () => {
  const res = await worker.fetch(mkreq('{not json'), env());
  assert.equal(res.status, 400);
});

test('wrong purpose → 400', async () => {
  const body = JSON.stringify({ purpose: 'signup', contact: { email: 'u@example.com' }, token: TOKEN_VAL });
  const res = await worker.fetch(mkreq(body), env());
  assert.equal(res.status, 400);
});

test('placeholder/weak token → 400 with NO provider call (never emailed)', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(null, { status: 200 });
  };
  const body = JSON.stringify({
    purpose: 'password_reset',
    contact: { email: 'u@example.com' },
    token: 'testtoken123',
  });
  const res = await worker.fetch(mkreq(body), env());
  assert.equal(res.status, 400);
  assert.equal(calls, 0);
});

test('wrong method → 405', async () => {
  const res = await worker.fetch(mkreq(undefined, { method: 'GET' }), env());
  assert.equal(res.status, 405);
});

test('provider failure → 502 (non-2xx)', async () => {
  globalThis.fetch = async () => new Response('provider says no', { status: 500 });
  const res = await worker.fetch(mkreq(emailBody), env());
  assert.equal(res.status, 502);
  const text = await res.text();
  assert.ok(!text.includes('provider says no'), 'provider body must not leak');
});

test('raw reset token and PII are never logged', async () => {
  globalThis.fetch = async () => new Response(null, { status: 200 });
  await worker.fetch(mkreq(emailBody), env());
  const all = logs.join('\n');
  assert.ok(!all.includes(TOKEN_VAL), 'token must not be logged');
  assert.ok(!all.includes('u@example.com'), 'email must not be logged');
});

test('reset origin cannot be overridden by the request body', async () => {
  let html = '';
  globalThis.fetch = async (_url, init) => {
    html = JSON.parse(init.body).html;
    return new Response(null, { status: 200 });
  };
  const body = JSON.stringify({
    purpose: 'password_reset',
    contact: { email: 'u@example.com' },
    token: TOKEN_VAL,
    redirect: 'https://evil.example/steal',
    origin: 'https://evil.example',
  });
  const res = await worker.fetch(mkreq(body), env());
  assert.equal(res.status, 200);
  assert.ok(html.includes('https://el-khabir-uat.vercel.app/reset-password'), 'fixed origin used');
  assert.ok(!html.includes('evil.example'), 'attacker origin must not appear');
});

test('oversized body → non-2xx', async () => {
  const huge = 'x'.repeat(8000);
  const res = await worker.fetch(mkreq(huge), env());
  assert.ok(res.status >= 400, `expected non-2xx, got ${res.status}`);
});

test('password reset uses reset subject and /reset-password link', async () => {
  let sent = null;
  globalThis.fetch = async (_url, init) => {
    sent = JSON.parse(init.body);
    return new Response(null, { status: 200 });
  };
  const res = await worker.fetch(mkreq(emailBody), env());
  assert.equal(res.status, 200);
  assert.ok(sent.subject.includes('إعادة تعيين'), 'reset subject');
  assert.ok(sent.html.includes('/reset-password?token='), 'reset link path');
  assert.ok(!sent.html.includes('/verify-email'), 'must not use verification path');
});

test('email verification uses verification subject and /verify-email link', async () => {
  let sent = null;
  globalThis.fetch = async (_url, init) => {
    sent = JSON.parse(init.body);
    return new Response(null, { status: 200 });
  };
  const res = await worker.fetch(mkreq(verifyBody), env());
  assert.equal(res.status, 200);
  assert.ok(sent.subject.includes('تأكيد'), 'verification subject');
  assert.ok(sent.html.includes('/verify-email?token='), 'verification link path');
  assert.ok(!sent.html.includes('/reset-password'), 'must not use reset path');
});

test('verification token and PII are never logged', async () => {
  globalThis.fetch = async () => new Response(null, { status: 200 });
  await worker.fetch(mkreq(verifyBody), env());
  const all = logs.join('\n');
  assert.ok(!all.includes(TOKEN_VAL), 'token must not be logged');
  assert.ok(!all.includes('u@example.com'), 'email must not be logged');
});

// --- Mailjet path (owner decision: keep Mailjet) ----------------------------

test('Mailjet reset: v3.1 endpoint, basic auth, approved sender, reset link, tracking disabled', async () => {
  let url = null;
  let init = null;
  globalThis.fetch = async (u, i) => {
    url = u;
    init = i;
    return new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  };
  const res = await worker.fetch(mkreq(emailBody), mailjetEnv());
  assert.equal(res.status, 200);
  assert.equal(url, 'https://api.mailjet.com/v3.1/send');
  assert.equal(init.method, 'POST');
  assert.equal(
    init.headers.authorization,
    `Basic ${Buffer.from('mj-public-key:mj-private-key').toString('base64')}`,
  );
  const msg = JSON.parse(init.body).Messages[0];
  assert.equal(msg.From.Email, 'emmara518@gmail.com');
  assert.equal(msg.From.Name, 'الخبير');
  assert.equal(msg.To[0].Email, 'u@example.com');
  assert.ok(msg.Subject.includes('إعادة تعيين'), 'reset subject');
  assert.ok(msg.HTMLPart.includes('/reset-password?token='), 'reset link path');
  assert.ok(msg.HTMLPart.includes(TOKEN_VAL), 'token present in the link');
  assert.ok(!msg.HTMLPart.includes('/verify-email'), 'must not use verification path');
  assert.ok(msg.TextPart.includes('/reset-password?token='), 'plain-text reset link');
  const resetHrefs = [...msg.HTMLPart.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(
    [...new Set(resetHrefs)],
    [`https://el-khabir-uat.vercel.app/reset-password?token=${TOKEN_VAL}`],
    'every HTML link is the direct auth URL (no tracking wrapper)',
  );
  assert.ok(!msg.HTMLPart.includes('mjt.lu'), 'no Mailjet tracking host');
  assert.equal(msg.TrackClicks, 'disabled', 'click tracking must be disabled per message');
  assert.equal(msg.TrackOpens, 'disabled', 'open tracking must be disabled per message');
  assert.equal(msg.TemplateID, undefined, 'must not depend on a legacy Mailjet template');
});

test('Mailjet verification: verification subject, /verify-email link, tracking disabled', async () => {
  let init = null;
  globalThis.fetch = async (_u, i) => {
    init = i;
    return new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  };
  const res = await worker.fetch(mkreq(verifyBody), mailjetEnv());
  assert.equal(res.status, 200);
  const msg = JSON.parse(init.body).Messages[0];
  assert.ok(msg.Subject.includes('تأكيد'), 'verification subject');
  assert.ok(msg.HTMLPart.includes('/verify-email?token='), 'verification link path');
  assert.ok(!msg.HTMLPart.includes('/reset-password'), 'must not use reset path');
  assert.ok(msg.TextPart.includes('/verify-email?token='), 'plain-text verification link');
  const verifyHrefs = [...msg.HTMLPart.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(
    [...new Set(verifyHrefs)],
    [`https://el-khabir-uat.vercel.app/verify-email?token=${TOKEN_VAL}`],
    'every HTML link is the direct auth URL (no tracking wrapper)',
  );
  assert.ok(!msg.HTMLPart.includes('mjt.lu'), 'no Mailjet tracking host');
  assert.equal(msg.TrackClicks, 'disabled');
  assert.equal(msg.TrackOpens, 'disabled');
});

test('Mailjet 2xx with a per-message error status → 502', async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ Messages: [{ Status: 'error' }] }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  const res = await worker.fetch(mkreq(emailBody), mailjetEnv());
  assert.equal(res.status, 502);
});

test('unknown EMAIL_PROVIDER → 502 with NO provider call (no silent fallback)', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(null, { status: 200 });
  };
  const res = await worker.fetch(mkreq(emailBody), env({ EMAIL_PROVIDER: 'sendgrid' }));
  assert.equal(res.status, 502);
  assert.equal(calls, 0);
});

test('Mailjet selected but credentials missing → 502 with NO provider call', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(null, { status: 200 });
  };
  const res = await worker.fetch(
    mkreq(emailBody),
    mailjetEnv({ MAILJET_API_SECRET: '', MAILJET_FROM_EMAIL: '' }),
  );
  assert.equal(res.status, 502);
  assert.equal(calls, 0);
});

test('Mailjet token, recipient, sender, and secret are never logged', async () => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  await worker.fetch(mkreq(verifyBody), mailjetEnv());
  const all = logs.join('\n');
  assert.ok(!all.includes(TOKEN_VAL), 'token must not be logged');
  assert.ok(!all.includes('u@example.com'), 'recipient must not be logged');
  assert.ok(!all.includes('emmara518@gmail.com'), 'sender must not be logged');
  assert.ok(!all.includes('mj-private-key'), 'secret must not be logged');
  assert.ok(all.includes('"provider":"mailjet"'), 'provider is logged for operability');
});

test('Mailjet link origin is fixed and trailing slashes are normalized', async () => {
  let init = null;
  globalThis.fetch = async (_u, i) => {
    init = i;
    return new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  };
  const res = await worker.fetch(
    mkreq(emailBody),
    mailjetEnv({ AUTH_WEB_ORIGIN: 'https://el-khabir-uat.vercel.app///' }),
  );
  assert.equal(res.status, 200);
  const msg = JSON.parse(init.body).Messages[0];
  assert.ok(
    msg.HTMLPart.includes('https://el-khabir-uat.vercel.app/reset-password?token='),
    'single-slash fixed origin',
  );
  assert.ok(!msg.HTMLPart.includes('vercel.app//reset-password'), 'no double slash');
});

test('Mailjet accepts legacy deployed sender variable names', async () => {
  let init = null;
  globalThis.fetch = async (_u, i) => {
    init = i;
    return new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });
  };
  const legacy = {
    WORKER_AUTH_TOKEN: TOKEN,
    RESET_WEB_ORIGIN: 'https://el-khabir.vercel.app',
    EMAIL_PROVIDER: 'mailjet',
    MAILJET_API_KEY: 'mj-public-key',
    MAILJET_API_SECRET: 'mj-private-key',
    MAILJET_SENDER_EMAIL: 'emmara518@gmail.com',
    MAILJET_SENDER_NAME: 'الخبير',
  };
  const res = await worker.fetch(mkreq(emailBody), legacy);
  assert.equal(res.status, 200);
  const msg = JSON.parse(init.body).Messages[0];
  assert.equal(msg.From.Email, 'emmara518@gmail.com');
  assert.equal(msg.From.Name, 'الخبير');
  assert.ok(msg.HTMLPart.includes('https://el-khabir.vercel.app/reset-password?token='));
});

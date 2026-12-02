/**
 * EL-KHABIR — Authentication Email Delivery Worker (entrypoint).
 *
 * Private backend relay implementing the application's existing
 * PASSWORD_RESET_DELIVERY contract for password reset and email verification.
 *
 * UAT SCOPE (CTO decision): EMAIL-ONLY.
 *   valid email -> Mailjet transactional email (owner decision; no migration)
 *   no email    -> generic unsupported-delivery (non-2xx); SMS is DEFERRED
 *                  and is never routed. The account model still allows
 *                  phone-only accounts; delivery for them is simply
 *                  unavailable until SMS is explicitly authorized.
 *
 * Content is generated here (version-controlled HTML + text) instead of a
 * Mailjet dashboard template. That removes the legacy template mismatch and
 * lets tests prove the exact subject/link for each purpose. Click and open
 * tracking are disabled PER MESSAGE so Mailjet cannot rewrite auth links.
 *
 * It never logs or persists the raw auth token, the auth link, full email,
 * full phone number, sender address, or provider credentials. Failures return
 * a generic non-2xx with no provider detail.
 */

import {
  bearerFrom,
  buildAuthLink,
  MAX_BODY_BYTES,
  parseDeliveryRequest,
  routeContact,
  safeEqual,
} from './contract';
import type { DeliveryPurpose } from './contract';

export type EmailProvider = 'mailjet' | 'resend';

export interface Env {
  /** Shared secret required on every request. */
  WORKER_AUTH_TOKEN: string;
  /** Fixed, server-side web origin for auth links (no open redirect). */
  AUTH_WEB_ORIGIN?: string;
  /** Legacy fallback for AUTH_WEB_ORIGIN. */
  RESET_WEB_ORIGIN?: string;
  /**
   * Explicit provider selection. Defaults to `mailjet` because that is the
   * owner-approved live provider. There is NO automatic fallback between
   * providers: a misconfigured provider fails closed instead of silently
   * switching credentials.
   */
  EMAIL_PROVIDER?: string;
  /** Mailjet Send API v3.1 credentials (secrets). */
  MAILJET_API_KEY?: string;
  MAILJET_API_SECRET?: string;
  /** Owner-approved sender. Must be an Active sender in Mailjet. */
  MAILJET_FROM_EMAIL?: string;
  MAILJET_FROM_NAME?: string;
  /** Legacy deployed Worker variable names; kept for live compatibility. */
  MAILJET_SENDER_EMAIL?: string;
  MAILJET_SENDER_NAME?: string;
  /** Legacy Resend path (kept for compatibility, not selected by default). */
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
}

const DEFAULT_WEB_ORIGIN = 'https://el-khabir-uat.vercel.app';
const DEFAULT_FROM_NAME = 'الخبير';
const MAILJET_ENDPOINT = 'https://api.mailjet.com/v3.1/send';

// --- Best-effort, per-isolate abuse guard -----------------------------------
// Durable rate limiting requires a KV/DO namespace (new infrastructure) which
// is intentionally NOT added here. This only blunts bursts within one isolate.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 60;
let windowStart = 0;
let windowCount = 0;

function overBudget(now: number): boolean {
  if (now - windowStart > WINDOW_MS) {
    windowStart = now;
    windowCount = 0;
  }
  windowCount += 1;
  return windowCount > MAX_PER_WINDOW;
}

// --- Response helpers -------------------------------------------------------
const GENERIC_FAIL = { error: 'delivery_failed' } as const;

function json(status: number, body: unknown = GENERIC_FAIL): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// --- Purpose-specific copy --------------------------------------------------

interface Copy {
  readonly subject: string;
  readonly lead: string;
  readonly cta: string;
  readonly ignore: string;
}

function copyFor(purpose: DeliveryPurpose): Copy {
  if (purpose === 'password_reset') {
    return {
      subject: 'إعادة تعيين كلمة المرور — الخبير',
      lead: 'وصلنا طلب لإعادة تعيين كلمة المرور لحسابك في الخبير.',
      cta: 'إعادة تعيين كلمة المرور',
      ignore: 'إذا لم تطلب إعادة تعيين كلمة المرور، تجاهل هذه الرسالة؛ لن يتم تغيير كلمة المرور.',
    };
  }
  return {
    subject: 'تأكيد البريد الإلكتروني — الخبير',
    lead: 'لتأكيد ملكيتك لعنوان البريد الإلكتروني، اضغط الزر التالي.',
    cta: 'تأكيد البريد الإلكتروني',
    ignore: 'إذا لم تطلب ذلك، تجاهل هذه الرسالة.',
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function emailText(purpose: DeliveryPurpose, link: string): string {
  const copy = copyFor(purpose);
  return [
    'الخبير',
    '',
    'مرحبًا،',
    '',
    copy.lead,
    '',
    `${copy.cta}:`,
    link,
    '',
    'الرابط صالح لفترة محدودة ويُستخدم مرة واحدة فقط.',
    '',
    copy.ignore,
    '',
    'هذه رسالة آلية من الخبير. لا تشارك هذا الرابط مع أي شخص.',
  ].join('\n');
}

function emailHtml(purpose: DeliveryPurpose, link: string): string {
  const copy = copyFor(purpose);
  const safeLink = escapeHtml(link);
  const paragraph = 'margin:0 0 16px 0;font-size:15px;line-height:1.8;color:#111827;';
  const muted = 'margin:0 0 12px 0;font-size:13px;line-height:1.7;color:#6b7280;';
  return [
    '<!doctype html>',
    '<html dir="rtl" lang="ar">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${copy.subject}</title></head>`,
    '<body dir="rtl" style="margin:0;padding:0;background:#f5f5f4;">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f5f4;">',
    '<tr><td align="center" style="padding:32px 16px;">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #e5e7eb;">',
    '<tr><td style="padding:32px;text-align:right;font-family:\'Segoe UI\',Tahoma,Arial,sans-serif;direction:rtl;">',
    '<div style="font-size:20px;font-weight:700;color:#111827;">الخبير</div>',
    '<div style="height:1px;background:#e5e7eb;margin:20px 0;"></div>',
    `<p style="${paragraph}">مرحبًا،</p>`,
    `<p style="${paragraph}">${copy.lead}</p>`,
    `<p style="margin:28px 0;"><a href="${safeLink}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-size:15px;font-weight:600;">${copy.cta}</a></p>`,
    `<p style="${muted}">الرابط صالح لفترة محدودة ويُستخدم مرة واحدة فقط.</p>`,
    `<p style="${muted}">${copy.ignore}</p>`,
    `<p style="margin:0 0 16px 0;font-size:12px;line-height:1.7;color:#9ca3af;word-break:break-all;">إذا لم يعمل الزر، انسخ الرابط التالي:<br><a href="${safeLink}" style="color:#0f766e;">${safeLink}</a></p>`,
    '<p style="margin:0;font-size:12px;line-height:1.7;color:#9ca3af;">هذه رسالة آلية من الخبير. لا تشارك هذا الرابط مع أي شخص.</p>',
    '</td></tr></table>',
    '</td></tr></table>',
    '</body></html>',
  ].join('');
}

// --- Provider calls ---------------------------------------------------------

function resolveProvider(env: Env): EmailProvider | null {
  const configured = (env.EMAIL_PROVIDER ?? 'mailjet').trim().toLowerCase();
  if (configured === 'mailjet') return 'mailjet';
  if (configured === 'resend') return 'resend';
  return null;
}

function basicAuth(username: string, password: string): string {
  return `Basic ${btoa(`${username}:${password}`)}`;
}

async function sendViaMailjet(
  env: Env,
  to: string,
  purpose: DeliveryPurpose,
  link: string,
): Promise<boolean> {
  const apiKey = env.MAILJET_API_KEY?.trim() ?? '';
  const apiSecret = env.MAILJET_API_SECRET?.trim() ?? '';
  const fromEmail = (env.MAILJET_FROM_EMAIL ?? env.MAILJET_SENDER_EMAIL)?.trim() ?? '';
  if (apiKey.length === 0 || apiSecret.length === 0 || fromEmail.length === 0) {
    return false;
  }
  const copy = copyFor(purpose);
  const fromName =
    env.MAILJET_FROM_NAME?.trim() || env.MAILJET_SENDER_NAME?.trim() || DEFAULT_FROM_NAME;
  const res = await fetch(MAILJET_ENDPOINT, {
    method: 'POST',
    headers: {
      authorization: basicAuth(apiKey, apiSecret),
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      Messages: [
        {
          From: {
            Email: fromEmail,
            Name: fromName,
          },
          To: [{ Email: to }],
          Subject: copy.subject,
          TextPart: emailText(purpose, link),
          HTMLPart: emailHtml(purpose, link),
          // Auth links must never be rewritten by Mailjet click tracking.
          // These are per-message overrides; account defaults cannot affect
          // this message, and no other mail type is sent by this Worker.
          TrackClicks: 'disabled',
          TrackOpens: 'disabled',
          Priority: 2,
        },
      ],
    }),
  });
  if (!res.ok) return false;
  // Mailjet returns 201 with `Messages[0].Status`. A 2xx can still contain a
  // per-message error (for example an inactive sender). Read only the status;
  // never log or return the provider body (it can contain the recipient).
  try {
    const body = (await res.json()) as { Messages?: Array<{ Status?: unknown }> };
    return body.Messages?.[0]?.Status !== 'error';
  } catch {
    // A malformed 2xx body does not prove failure; the provider accepted it.
    return true;
  }
}

async function sendViaResend(
  env: Env,
  to: string,
  purpose: DeliveryPurpose,
  link: string,
): Promise<boolean> {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) return false;
  const copy = copyFor(purpose);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL,
      to: [to],
      subject: copy.subject,
      text: emailText(purpose, link),
      html: emailHtml(purpose, link),
    }),
  });
  return res.ok; // 2xx only; response body never read/logged
}

async function sendEmail(
  env: Env,
  provider: EmailProvider | null,
  to: string,
  purpose: DeliveryPurpose,
  link: string,
): Promise<boolean> {
  if (provider === 'mailjet') return sendViaMailjet(env, to, purpose, link);
  if (provider === 'resend') return sendViaResend(env, to, purpose, link);
  return false;
}

// --- Entrypoint -------------------------------------------------------------

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/' && url.pathname !== '') {
      return json(404);
    }
    if (request.method !== 'POST') {
      return json(405);
    }

    const declared = Number(request.headers.get('content-length') ?? '0');
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      return json(413);
    }

    const provided = bearerFrom(request.headers.get('authorization'));
    const expected = env.WORKER_AUTH_TOKEN ?? '';
    if (expected.length === 0 || provided === null || !safeEqual(provided, expected)) {
      return json(401);
    }

    if (overBudget(Date.now())) {
      return json(429);
    }

    const raw = await request.text();
    const parsed = parseDeliveryRequest(raw);
    if (!parsed.ok) {
      return json(400);
    }

    const channel = routeContact(parsed.value.contact);
    if (channel === null) {
      // Phone-only (or no usable email): SMS is DEFERRED for UAT. Generic
      // unsupported-delivery result — never reveals account existence.
      console.log(
        JSON.stringify({
          event: `${parsed.value.purpose}_delivery`,
          channel: 'unsupported',
          provider: 'none',
          ok: false,
        }),
      );
      return json(422);
    }

    const webOrigin = env.AUTH_WEB_ORIGIN ?? env.RESET_WEB_ORIGIN ?? DEFAULT_WEB_ORIGIN;
    const link = buildAuthLink(webOrigin, parsed.value.purpose, parsed.value.token);
    const provider = resolveProvider(env);

    try {
      const delivered = await sendEmail(
        env,
        provider,
        parsed.value.contact.email as string,
        parsed.value.purpose,
        link,
      );

      // Sanitized, PII-free, token-free log line.
      console.log(
        JSON.stringify({
          event: `${parsed.value.purpose}_delivery`,
          channel: 'email',
          provider: provider ?? 'none',
          ok: delivered,
        }),
      );

      return delivered ? json(200, { status: 'accepted' }) : json(502);
    } catch {
      console.log(
        JSON.stringify({
          event: `${parsed.value.purpose}_delivery`,
          channel: 'email',
          provider: provider ?? 'none',
          ok: false,
        }),
      );
      return json(502);
    }
  },
};

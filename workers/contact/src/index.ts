// Receives messages from the Contact screen and emails them to the site owner.
// The repo is public: the destination address lives only in the CONTACT_TO
// secret, and no response, log line or error may include it.

export interface Env {
  EMAIL: {
    send(message: { to: string; from: { email: string; name: string }; replyTo?: string; subject: string; text: string }): Promise<unknown>;
  };
  RATE_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
  CONTACT_TO: string;
  TURNSTILE_SECRET: string;
}

const SITE_ORIGIN = 'https://tirthshroff.com';
const SITE_HOSTNAME = 'tirthshroff.com';
const FROM = { email: 'hello@tirthshroff.com', name: 'Website contact form' };
const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const DNS_URL = 'https://cloudflare-dns.com/dns-query';

const MAX_MESSAGE = 2000; // keep in step with the textarea's maxlength
const MAX_EMAIL = 254;
const MAX_BODY_BYTES = 16_000;
const VERIFY_TIMEOUT_MS = 5000; // well inside the page's own timeout, so a retry can't deliver twice
const DNS_TIMEOUT_MS = 3000;
// \p{C} covers control and direction-override characters.
const EMAIL_PATTERN = /^[^\s\p{C}@<>",;:()[\]\\]+@[^\s\p{C}@<>",;:()[\]\\]+\.[^\s\p{C}@<>",;:()[\]\\]+$/u;

function reply(status: number, error?: string) {
  return Response.json(error ? { ok: false, error } : { ok: true }, {
    status,
    headers: { 'Access-Control-Allow-Origin': SITE_ORIGIN, Vary: 'Origin', 'Cache-Control': 'no-store' },
  });
}

/** Reads the body, giving up as soon as it passes the limit. Null means too large. */
async function readBody(request: Request) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function isHuman(token: string, ip: string, secret: string) {
  const res = await fetch(SITEVERIFY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret, response: token, remoteip: ip }),
    signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
  });
  const result = (await res.json()) as { success?: boolean; hostname?: string; action?: string };
  return result.success === true && result.hostname === SITE_HOSTNAME && result.action === 'contact';
}

interface DnsReply {
  Status: number;
  Answer?: { type: number; data: string }[];
}

async function lookup(name: string, type: 'MX' | 'A' | 'AAAA', signal: AbortSignal) {
  const url = `${DNS_URL}?${new URLSearchParams({ name, type })}`;
  const res = await fetch(url, { headers: { Accept: 'application/dns-json' }, signal });
  const { Status, Answer = [] } = (await res.json()) as DnsReply;
  if (Status !== 0 && Status !== 3) throw new Error('dns'); // 3: no such domain
  const code = { A: 1, MX: 15, AAAA: 28 }[type];
  return Answer.filter((record) => record.type === code).map((record) => record.data);
}

/**
 * False only when DNS says for certain that a domain can't receive email. If the
 * lookup fails or is slow, the message goes through rather than getting lost.
 */
async function canReceiveEmail(domain: string) {
  try {
    const signal = AbortSignal.timeout(DNS_TIMEOUT_MS);
    const name = new URL(`https://${domain}`).hostname; // turns münchen.de into its DNS form
    const servers = await lookup(name, 'MX', signal);
    // A lone "." is how a domain says it takes no email.
    if (servers.length) return servers.some((server) => !/^\d+\s+\.$/.test(server));
    // Without mail servers, email goes to the domain's own address, if it has one.
    const addresses = await Promise.all([lookup(name, 'A', signal), lookup(name, 'AAAA', signal)]);
    return addresses.flat().length > 0;
  } catch {
    return true;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': SITE_ORIGIN,
          'Access-Control-Allow-Methods': 'POST',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      });
    }
    if (new URL(request.url).pathname !== '/contact') return reply(404, 'not_found');
    if (request.method !== 'POST') return reply(405, 'method_not_allowed');
    if (request.headers.get('Origin') !== SITE_ORIGIN) return reply(403, 'forbidden');

    try {
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
      if (!(await env.RATE_LIMITER.limit({ key: ip })).success) return reply(429, 'rate_limited');

      const raw = await readBody(request);
      if (raw === null) return reply(413, 'too_large');
      let body: Record<string, unknown> | null;
      try {
        body = JSON.parse(raw);
      } catch {
        return reply(400, 'invalid');
      }

      const message = typeof body?.message === 'string' ? body.message.trim() : '';
      const email = typeof body?.email === 'string' ? body.email.trim() : '';
      const token = typeof body?.token === 'string' ? body.token : '';
      if (!message || message.length > MAX_MESSAGE) return reply(400, 'invalid_message');
      if (email && (email.length > MAX_EMAIL || !EMAIL_PATTERN.test(email))) return reply(400, 'invalid_email');
      if (email && !(await canReceiveEmail(email.split('@')[1]))) return reply(400, 'invalid_domain');
      if (!token || !(await isHuman(token, ip, env.TURNSTILE_SECRET))) return reply(403, 'not_verified');

      await env.EMAIL.send({
        to: env.CONTACT_TO,
        from: FROM,
        ...(email && { replyTo: email }),
        subject: `[tirthshroff.com] New message${email ? ` from ${email}` : ''}`,
        text: [
          message,
          '',
          '--',
          email ? `Reply to: ${email}` : 'No email address was left, so this one cannot be replied to.',
          'Sent from the contact form on tirthshroff.com.',
        ].join('\n'),
      });
      return reply(200);
    } catch (error) {
      // Log the code only: Email Service messages can quote the destination address.
      console.error('contact: failed', (error as { code?: string })?.code ?? 'unknown');
      return reply(502, 'send_failed');
    }
  },
};

import { test, expect } from '@playwright/test';
import { isEmail, suggestDomain } from '../src/scripts/email';
import worker, { type Env } from '../workers/contact/src/index';

const OWNER = 'owner@inbox.example';
// What Cloudflare's DNS service answers for each record type. A missing type means no records.
type Dns = { status?: number } & Partial<Record<'MX' | 'A' | 'AAAA', string[]>>;
const RECORD = { A: 1, MX: 15, AAAA: 28 };
type Sent = Parameters<Env['EMAIL']['send']>[0];

function setup({
  allowed = true,
  sendError,
  verify = {},
  dns = { MX: ['10 mail.example.'] },
}: { allowed?: boolean; sendError?: Error; verify?: object; dns?: Dns | Error } = {}) {
  const sent: Sent[] = [];
  const looked: string[] = [];
  const env: Env = {
    CONTACT_TO: OWNER,
    TURNSTILE_SECRET: 'secret',
    RATE_LIMITER: { limit: async () => ({ success: allowed }) },
    EMAIL: {
      send: async (m) => {
        if (sendError) throw sendError;
        sent.push(m);
      },
    },
  };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'cloudflare-dns.com') {
      if (dns instanceof Error) throw dns;
      const type = url.searchParams.get('type') as 'MX' | 'A' | 'AAAA';
      looked.push(`${type} ${url.searchParams.get('name')}`);
      const Answer = dns[type]?.map((data) => ({ type: RECORD[type], data }));
      return Response.json({ Status: dns.status ?? 0, Answer });
    }
    return Response.json({ success: true, hostname: 'tirthshroff.com', action: 'contact', ...verify });
  };
  const post = (body: unknown, origin = 'https://tirthshroff.com') =>
    worker.fetch(
      new Request('https://api.tirthshroff.com/contact', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
      env,
    );
  return { sent, looked, post };
}

const realFetch = globalThis.fetch;
test.afterEach(() => {
  globalThis.fetch = realFetch;
});

test('emails the owner from the alias, with the visitor as reply-to', async () => {
  const { sent, post } = setup();
  const res = await post({ message: ' Hi ', email: 'jordan@example.com', token: 't' });
  expect(res.status).toBe(200);
  expect(sent[0]).toMatchObject({
    to: OWNER,
    from: { email: 'hello@tirthshroff.com' },
    replyTo: 'jordan@example.com',
    subject: '[tirthshroff.com] New message from jordan@example.com',
  });
  expect(sent[0].text).toMatch(/^Hi\n/);
});

test('without an email there is no reply-to', async () => {
  const { sent, post } = setup();
  expect((await post({ message: 'Hi', token: 't' })).status).toBe(200);
  expect(sent[0]).not.toHaveProperty('replyTo');
});

for (const [name, body, status] of [
  ['an empty message', { message: '  ', token: 't' }, 400],
  ['a message that is too long', { message: 'x'.repeat(2001), token: 't' }, 400],
  ['a header injection in the email', { message: 'Hi', email: 'a@b.co\r\nBcc: c@d.co', token: 't' }, 400],
  ['a direction override in the email', { message: 'Hi', email: 'a\u202e@b.co', token: 't' }, 400],
  ['a body that is too large', { message: 'Hi', token: 'x'.repeat(16_001) }, 413],
  ['a missing token', { message: 'Hi' }, 403],
  ['broken JSON', '{', 400],
  ['null', 'null', 400],
] as const) {
  test(`rejects ${name}`, async () => {
    const { sent, post } = setup();
    expect((await post(body)).status).toBe(status);
    expect(sent).toEqual([]);
  });
}

test('rejects failed checks, other sites and too many messages', async () => {
  const good = { message: 'Hi', token: 't' };
  expect((await setup({ verify: { success: false } }).post(good)).status).toBe(403);
  expect((await setup({ verify: { hostname: 'evil.example' } }).post(good)).status).toBe(403);
  expect((await setup().post(good, 'https://evil.example')).status).toBe(403);
  expect((await setup({ allowed: false }).post(good)).status).toBe(429);
});

test('never reveals the owner address, even when sending fails', async () => {
  const logged: string[] = [];
  const realError = console.error;
  console.error = (...args) => void logged.push(args.join(' '));
  try {
    const { post } = setup({ sendError: Object.assign(new Error(`${OWNER} is not verified`), { code: 'E_X' }) });
    const res = await post({ message: 'Hi', token: 't' });
    expect(res.status).toBe(502);
    expect((await res.text()) + JSON.stringify([...res.headers]) + logged.join()).not.toContain(OWNER);
  } finally {
    console.error = realError;
  }
});

const VALID = ['jordan@example.com', 'a@b.co', 'first.last+tag@mail.example.co.uk', "o'neil@example.ie", 'jo@münchen.de', 'jo@example.xn--p1ai'];
const INVALID = [
  'jordan', 'jordan@', '@example.com', 'jordan@gmail', 'jordan@gmail.', 'jordan@gmail.c', 'jordan@.com',
  'jordan@gmail..com', 'jordan@-gmail.com', 'jordan@gmail,com', 'jor dan@gmail.com', 'a@b@c.com', '.a@b.co',
  'a..b@c.co', 'a.@b.co', 'a@1.2.3.4', 'a\u202e@b.co', '"a"@b.co', `${'a'.repeat(65)}@b.co`,
];

test('the page check catches malformed addresses, and the Worker takes all it accepts', async () => {
  expect(VALID.filter((a) => !isEmail(a))).toEqual([]);
  expect(INVALID.filter(isEmail)).toEqual([]);
  const { post } = setup();
  for (const email of VALID) expect((await post({ message: 'Hi', email, token: 't' })).status, email).toBe(200);
});

for (const [name, dns, status] of [
  ['takes a domain with mail servers', { MX: ['5 mx.example.'] }, 200],
  ['takes a domain with only an address', { AAAA: ['2001:db8::1'] }, 200],
  ['refuses a domain that does not exist', { status: 3 }, 400],
  ['refuses a domain with no records', {}, 400],
  ['refuses a domain that says it takes no email', { MX: ['0 .'], A: ['192.0.2.1'] }, 400],
  ['lets the message through when the lookup breaks', new Error('timeout'), 200],
  ['lets the message through when DNS reports a failure', { status: 2 }, 200],
] as [string, Dns | Error, number][]) {
  test(`domain check ${name}`, async () => {
    const { sent, post } = setup({ dns });
    const res = await post({ message: 'Hi', email: 'jo@example.com', token: 't' });
    expect(res.status).toBe(status);
    if (status === 400) expect(await res.json()).toEqual({ ok: false, error: 'invalid_domain' });
    expect(sent).toHaveLength(status === 200 ? 1 : 0);
  });
}

test('the domain check looks up only the domain, and only when an email was left', async () => {
  const { looked, post } = setup();
  await post({ message: 'Hi', token: 't' });
  expect(looked).toEqual([]);
  await post({ message: 'Hi', email: 'jo@m\u00fcnchen.de', token: 't' });
  expect(looked).toEqual(['MX xn--mnchen-3ya.de']);
});

test('suggests a domain for likely typos only', () => {
  const suggestions = {
    'jo@gmial.com': 'gmail.com',
    'jo@GMAI.com': 'gmail.com',
    'jo@gmail.con': 'gmail.com',
    'jo@gmail.co': 'gmail.com',
    'jo@gmial.con': 'gmail.com',
    'jo@hotmial.com': 'hotmail.com',
    'jo@outlok.com': 'outlook.com',
    'jo@company.con': 'company.com',
    'jo@gmail.com': '',
    'jo@ymail.com': '',
    'jo@mail.com': '',
    'jo@email.com': '',
    'jo@hotmail.co.uk': '',
    'jo@company.co': '',
    'jo@gmial': '',
  };
  for (const [address, domain] of Object.entries(suggestions)) expect(suggestDomain(address), address).toBe(domain);
  // These may just be unfinished: gmail.com, company.consulting.
  expect(suggestDomain('jo@gmail.co', true)).toBe('');
  expect(suggestDomain('jo@company.con', true)).toBe('');
  expect(suggestDomain('jo@gmial.com', true)).toBe('gmail.com');
});

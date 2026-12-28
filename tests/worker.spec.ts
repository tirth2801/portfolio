import { test, expect } from '@playwright/test';
import { isEmail } from '../src/scripts/email';
import worker, { type Env } from '../workers/contact/src/index';

const OWNER = 'owner@inbox.example';
type Sent = Parameters<Env['EMAIL']['send']>[0];

function setup({ allowed = true, sendError, verify = {} }: { allowed?: boolean; sendError?: Error; verify?: object } = {}) {
  const sent: Sent[] = [];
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
  globalThis.fetch = async () =>
    Response.json({ success: true, hostname: 'tirthshroff.com', action: 'contact', ...verify });
  const post = (body: unknown, origin = 'https://tirthshroff.com') =>
    worker.fetch(
      new Request('https://api.tirthshroff.com/contact', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
      env,
    );
  return { sent, post };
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

import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

const API = 'https://api.tirthshroff.com/contact';

/** Stands in for Cloudflare: a spam check that passes, and a Worker that answers `status`. */
async function mockCloudflare(page: Page, status = 200, body: object = { ok: true }) {
  const received: Record<string, string>[] = [];
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `let done; window.turnstile = {
        render: (el, o) => { done = o.callback; return 'w1'; },
        execute: () => setTimeout(() => done('test-token')),
        remove: () => {},
      };`,
    }),
  );
  await page.route(API, async (route) => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    received.push(route.request().postDataJSON());
    return route.fulfill({ status, headers, json: body });
  });
  return received;
}

async function openForm(page: Page) {
  await page.goto('/#contact');
  await page.getByRole('button', { name: 'EMAIL ME' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

test('sends a message without an email address', async ({ page }) => {
  const received = await mockCloudflare(page);
  await openForm(page);
  await expect(page.getByLabel('Your email', { exact: true })).toBeHidden();
  await page.getByLabel('Message', { exact: true }).fill('Hello there');
  await page.getByRole('button', { name: 'SEND MESSAGE' }).click();
  await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();
  expect(received).toEqual([{ message: 'Hello there', email: '', token: 'test-token' }]);

  await page.getByRole('button', { name: 'DONE' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'EMAIL ME' }).click();
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue('');
});

test('the email field opens from its button, is checked, and is sent', async ({ page }) => {
  const received = await mockCloudflare(page);
  await openForm(page);
  await page.getByLabel('Message', { exact: true }).fill('Hello');
  await page.getByRole('button', { name: /ADD YOUR EMAIL/ }).click();
  const email = page.getByLabel('Your email', { exact: true });
  await expect(email).toBeFocused();

  await email.fill('jordan@');
  await page.getByRole('button', { name: 'SEND MESSAGE' }).click();
  await expect(page.getByRole('alert')).toContainText("valid email");
  expect(received).toEqual([]);

  await email.fill('jordan@example.com');
  await page.getByRole('button', { name: 'SEND MESSAGE' }).click();
  await expect(page.getByText('to jordan@example.com')).toBeVisible();
  expect(received[0].email).toBe('jordan@example.com');
});

test('removing the email clears it', async ({ page }) => {
  const received = await mockCloudflare(page);
  await openForm(page);
  await page.getByLabel('Message', { exact: true }).fill('Hello');
  await page.getByRole('button', { name: /ADD YOUR EMAIL/ }).click();
  await page.getByLabel('Your email', { exact: true }).fill('jordan@example.com');
  await page.getByRole('button', { name: 'Remove your email' }).click();
  await page.getByRole('button', { name: 'SEND MESSAGE' }).click();
  await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();
  expect(received[0].email).toBe('');
});

test('an empty message is not sent', async ({ page }) => {
  const received = await mockCloudflare(page);
  await openForm(page);
  await page.getByRole('button', { name: 'SEND MESSAGE' }).click();
  await expect(page.getByRole('alert')).toContainText('Write a message first');
  expect(received).toEqual([]);
});

test('a failed send keeps the message, and so does closing the window', async ({ page }) => {
  await mockCloudflare(page, 502, { ok: false, error: 'send_failed' });
  await openForm(page);
  const message = page.getByLabel('Message', { exact: true });
  await message.fill('Keep me');
  await page.getByRole('button', { name: 'SEND MESSAGE' }).click();
  await expect(page.getByRole('alert')).toContainText("didn't send");
  await expect(message).toHaveValue('Keep me');
  await expect(page.getByRole('button', { name: 'SEND MESSAGE' })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'EMAIL ME' }).click();
  await expect(message).toHaveValue('Keep me');
});

test('a blocked spam check shows an error instead of hanging', async ({ page }) => {
  await openForm(page); // the fixture blocks challenges.cloudflare.com
  await page.getByLabel('Message', { exact: true }).fill('Hello');
  await page.getByRole('button', { name: 'SEND MESSAGE' }).click();
  await expect(page.getByRole('alert')).toContainText("didn't send");
  await expect(page.getByRole('button', { name: 'SEND MESSAGE' })).toBeEnabled();
});

test('the window fits the screen, with buttons big enough to tap', async ({ page }) => {
  await openForm(page);
  await page.getByRole('button', { name: /ADD YOUR EMAIL/ }).click();
  const overflow = await page.getByRole('dialog').evaluate((d) => d.scrollWidth - d.clientWidth);
  expect(overflow).toBe(0);
  const heights = await page
    .getByRole('dialog')
    .getByRole('button')
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).offsetHeight));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
});

test('cancelling during the spam check sends nothing and keeps the draft', async ({ page }) => {
  const received = await mockCloudflare(page);
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.turnstile = {
        render: (el, o) => { window.passCheck = () => o.callback('late-token'); return 'w1'; },
        execute: () => { window.checking = true; },
        remove: () => {},
      };`,
    }),
  );
  await openForm(page);
  const message = page.getByLabel('Message', { exact: true });
  await message.fill('Changed my mind');
  await page.getByRole('button', { name: 'SEND MESSAGE' }).click();
  await page.waitForFunction(() => 'checking' in window);
  await expect(message).not.toBeEditable();

  await page.getByRole('button', { name: 'CANCEL' }).click();
  await page.evaluate(() => (window as unknown as { passCheck(): void }).passCheck());
  await page.getByRole('button', { name: 'EMAIL ME' }).click();
  await expect(message).toHaveValue('Changed my mind');
  await expect(message).toBeEditable();
  await expect(page.getByRole('button', { name: 'SEND MESSAGE' })).toBeEnabled();
  expect(received).toEqual([]);
});

test('the window stays open while the message is on its way', async ({ page }) => {
  await mockCloudflare(page);
  let finish = () => {};
  const held = new Promise<void>((resolve) => (finish = resolve));
  await page.route(API, async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.fallback();
  });
  await openForm(page);
  await page.getByLabel('Message', { exact: true }).fill('Hello');
  await page.getByRole('button', { name: 'SEND MESSAGE' }).click();
  await expect(page.getByRole('button', { name: 'CANCEL' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  finish();
  await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();
});

for (const [name, script] of [
  ['script never loads', null],
  ['check never answers', `window.turnstile = { render: () => 'w1', execute: () => {}, remove: () => {} };`],
] as const) {
  test(`gives up when the spam ${name}`, async ({ page }) => {
    await page.clock.install();
    await page.route('https://challenges.cloudflare.com/**', (route) =>
      script === null ? new Promise<void>(() => {}) : route.fulfill({ contentType: 'text/javascript', body: script }),
    );
    await openForm(page);
    await page.getByLabel('Message', { exact: true }).fill('Hello');
    const send = page.getByRole('button', { name: /SEND/ });
    await send.click();
    await expect(send).toBeDisabled();
    await page.clock.runFor(31_000);
    await expect(page.getByRole('alert')).toContainText("didn't send");
    await expect(send).toBeEnabled();
  });
}

test('sending works after a blocker first served an empty script', async ({ page }) => {
  const received = await mockCloudflare(page);
  await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }), {
    times: 1,
  });
  const stub = page.waitForResponse('https://challenges.cloudflare.com/**');
  await openForm(page);
  await stub;
  await page.getByLabel('Message', { exact: true }).fill('Hello');
  await expect(async () => {
    await page.getByRole('button', { name: 'SEND MESSAGE' }).click({ timeout: 1000 });
    await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible({ timeout: 1000 });
  }).toPass();
  expect(received).toHaveLength(1);
});

test('leaving during a send still shows the result on return', async ({ page }) => {
  await mockCloudflare(page);
  let finish = () => {};
  const held = new Promise<void>((resolve) => (finish = resolve));
  await page.route(API, async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.fallback();
  });
  await page.goto('/#work');
  await openForm(page);
  await page.getByLabel('Message', { exact: true }).fill('Hello');
  await page.getByRole('button', { name: 'SEND MESSAGE' }).click();
  await expect(page.getByRole('button', { name: 'CANCEL' })).toBeDisabled();
  await page.goBack();
  await expect(page.getByRole('dialog')).toBeHidden();
  const answered = page.waitForResponse((r) => r.url() === API && r.request().method() === 'POST');
  finish();
  await answered;
  await expect(page.locator('#contact-message')).toHaveValue('');

  await page.goForward();
  await page.getByRole('button', { name: 'EMAIL ME' }).click();
  await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();
});

test('an invalid email is flagged at the field and blocks sending until fixed or removed', async ({ page }) => {
  const received = await mockCloudflare(page);
  await openForm(page);
  const message = page.getByLabel('Message', { exact: true });
  const email = page.getByLabel('Your email', { exact: true });
  const send = page.getByRole('button', { name: 'SEND MESSAGE' });
  await message.fill('Hello');
  await page.getByRole('button', { name: /ADD YOUR EMAIL/ }).click();

  // No nagging mid-word; the warning comes on leaving the field.
  await email.pressSequentially('jordan@gmail');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await message.focus();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveAccessibleDescription(/valid email/);
  await expect(send).toBeDisabled();

  await email.focus();
  await email.press('End');
  await email.pressSequentially('.com');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(send).toBeEnabled();

  await email.fill('jordan@gmail');
  await message.focus();
  await expect(send).toBeDisabled();
  await page.getByRole('button', { name: 'Remove your email' }).click();
  await expect(send).toBeEnabled();

  // An open but empty field is fine: the address is optional.
  await page.getByRole('button', { name: /ADD YOUR EMAIL/ }).click();
  await message.focus();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await send.click();
  await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();
  expect(received).toHaveLength(1);
  expect(received[0].email).toBe('');
});

test('the email warning does not move the buttons, so pressing Cancel still works', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openForm(page);
  await page.getByRole('button', { name: /ADD YOUR EMAIL/ }).click();
  const cancel = page.getByRole('button', { name: 'CANCEL' });
  const before = await cancel.boundingBox();
  await page.getByLabel('Your email', { exact: true }).fill('jordan@gmail');
  await page.getByLabel('Message', { exact: true }).focus();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await cancel.boundingBox()).toEqual(before);
});

test('a likely typo gets a one-tap fix that moves nothing and never blocks sending', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const received = await mockCloudflare(page);
  await openForm(page);
  await page.getByLabel('Message', { exact: true }).fill('Hello');
  await page.getByRole('button', { name: /ADD YOUR EMAIL/ }).click();
  const email = page.getByLabel('Your email', { exact: true });
  const send = page.getByRole('button', { name: 'SEND MESSAGE' });
  const before = await send.boundingBox();

  await email.pressSequentially('jordan@gmial.com');
  const fix = page.getByRole('button', { name: 'Did you mean gmail.com?' });
  await expect(fix).toBeVisible();
  await expect(send).toBeEnabled();
  expect(await send.boundingBox()).toEqual(before);
  expect((await fix.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await fix.click();
  await expect(email).toHaveValue('jordan@gmail.com');
  await expect(fix).toBeHidden();
  await expect(page.getByText('Only used to reply to you.')).toBeVisible();

  await email.fill('jordan@gmial.com');
  await send.click();
  await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();
  expect(received[0].email).toBe('jordan@gmial.com');
});

test('a domain that cannot receive email is flagged and stays blocked until changed', async ({ page }) => {
  const received = await mockCloudflare(page, 400, { ok: false, error: 'invalid_domain' });
  await openForm(page);
  const message = page.getByLabel('Message', { exact: true });
  const email = page.getByLabel('Your email', { exact: true });
  const send = page.getByRole('button', { name: 'SEND MESSAGE' });
  await message.fill('Hello');
  await page.getByRole('button', { name: /ADD YOUR EMAIL/ }).click();
  await email.fill('jordan@no-such-place.con');
  await send.click();
  await expect(page.getByRole('alert')).toHaveText("That address can't receive email.");
  await expect(email).toBeFocused();
  await expect(message).toHaveValue('Hello');

  await message.focus();
  await expect(send).toBeDisabled();
  expect(received).toHaveLength(1);

  await page.getByRole('button', { name: 'Did you mean no-such-place.com?' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(send).toBeEnabled();
});

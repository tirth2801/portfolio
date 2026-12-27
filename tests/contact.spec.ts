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
  await expect(page.getByRole('alert')).toContainText("doesn't look right");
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

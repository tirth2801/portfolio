import { test as base, expect, type Page } from '@playwright/test';

export const SCREENS = [
  { id: 'home', title: 'Tirth Shroff' },
  { id: 'about', title: 'About · Tirth Shroff' },
  { id: 'skills', title: 'Skills · Tirth Shroff' },
  { id: 'projects', title: 'Projects · Tirth Shroff' },
  { id: 'work', title: 'Work · Tirth Shroff' },
  { id: 'education', title: 'School · Tirth Shroff' },
  { id: 'contact', title: 'Contact · Tirth Shroff' },
];

// The production build carries the analytics beacon. Block everything that isn't
// the local server so test runs never count as visits or depend on the network.
export const test = base.extend({
  context: async ({ context }, use) => {
    await context.route(
      (url) => url.hostname !== 'localhost',
      (route) => route.abort(),
    );
    await use(context);
  },
});

/** Asserts that `id` is the one visible screen, and that the tab title and dock agree. */
export async function expectScreen(page: Page, id: string) {
  const screen = SCREENS.find((s) => s.id === id)!;
  await expect(page.locator('[data-screen]:visible')).toHaveCount(1);
  await expect(page.locator(`[data-screen="${id}"]`)).toBeVisible();
  await expect(page).toHaveTitle(screen.title);
  await expect(page.locator('.os-dock-btn[aria-current="true"]')).toHaveAttribute('data-screen-target', id);
}

export { expect };

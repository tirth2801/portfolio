import { test, expect, expectScreen, SCREENS } from './fixtures';

test('every dock link opens its screen', async ({ page }) => {
  await page.goto('/');
  for (const { id } of [...SCREENS].reverse()) {
    await page.locator(`.os-dock-btn[data-screen-target="${id}"]`).click();
    await expectScreen(page, id);
  }
});

test('the dock is always open and the menu button is hidden', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#os-dock')).toBeVisible();
  await expect(page.locator('#os-menu-toggle')).toBeHidden();
});

test('the Konami code shows the easter egg', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#glitch-overlay')).toBeHidden();
  for (const key of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a']) {
    await page.keyboard.press(key);
  }
  await expect(page.locator('#glitch-overlay')).toBeVisible();
});

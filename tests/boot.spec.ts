import { test, expect } from './fixtures';

test.describe('with motion on', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('the boot screen clears by itself', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#boot-overlay')).toBeVisible();
    await expect(page.locator('#boot-overlay')).toHaveCount(0);
  });

  test('a click skips the boot screen', async ({ page }) => {
    // Freeze timers so only the click can remove the overlay.
    await page.clock.install();
    await page.goto('/');
    await page.locator('#boot-overlay').click();
    await expect(page.locator('#boot-overlay')).toHaveCount(0);
  });
});

test('reduced motion skips the boot screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#boot-overlay')).toHaveCount(0);
  await expect(page.locator('[data-typed-role]')).not.toBeEmpty();
});

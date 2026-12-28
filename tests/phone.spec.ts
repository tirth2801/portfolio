import { test, expect, expectScreen, SCREENS } from './fixtures';

const TOUCH_TARGET = 44;

test('the menu opens, navigates and closes', async ({ page }) => {
  await page.goto('/');
  const dock = page.locator('#os-dock');
  const toggle = page.locator('#os-menu-toggle');
  await expect(dock).toBeHidden();

  await toggle.tap();
  await expect(dock).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.os-dock-btn[data-screen-target="projects"]').tap();
  await expect(dock).toBeHidden();
  await expectScreen(page, 'projects');

  // Tapping the screen you are already on still closes the menu.
  await toggle.tap();
  await page.locator('.os-dock-btn[data-screen-target="projects"]').tap();
  await expect(dock).toBeHidden();
});

test('the menu closes on an outside tap and on Escape', async ({ page }) => {
  await page.goto('/');
  const dock = page.locator('#os-dock');
  const toggle = page.locator('#os-menu-toggle');

  await toggle.tap();
  await expect(dock).toBeVisible();
  const { width, height } = page.viewportSize()!;
  await page.touchscreen.tap(width - 10, height / 2);
  await expect(dock).toBeHidden();

  await toggle.tap();
  await expect(dock).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dock).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('the menu closes when Back changes the screen', async ({ page }) => {
  await page.goto('/#work');
  await page.goto('/#about');
  await page.locator('#os-menu-toggle').tap();
  await expect(page.locator('#os-dock')).toBeVisible();
  await page.goBack();
  await expectScreen(page, 'work');
  await expect(page.locator('#os-dock')).toBeHidden();
});

test('the avatar stays in the status bar and only speaks when tapped', async ({ page }) => {
  await page.goto('/#work');
  await expectScreen(page, 'work');
  const bubble = page.locator('#companion-bubble');
  await expect(bubble).toBeHidden();

  const avatar = (await page.locator('#companion-avatar').boundingBox())!;
  const bar = (await page.locator('.os-statusbar').boundingBox())!;
  expect(avatar.y + avatar.height).toBeLessThanOrEqual(bar.y + bar.height);

  await page.locator('#companion-avatar').tap();
  await expect(bubble).toBeVisible();
});

for (const width of [320, 390]) {
  test(`every screen fits a ${width}px phone, with buttons big enough to tap`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/');
    for (const { id } of SCREENS) {
      await page.goto(`/#${id}`);
      await expectScreen(page, id);

      const overflowing = await page.evaluate(() => {
        const viewport = document.querySelector('.os-viewport')!;
        return [document.documentElement, viewport].filter((el) => el.scrollWidth > el.clientWidth).length;
      });
      expect(overflowing, `${id} scrolls sideways`).toBe(0);

      const small = await page
        .locator(`[data-screen="${id}"] :is(.btn, .about-links a, .contact-links :is(a, button), .project-card-links a)`)
        .evaluateAll(
          (links, min) =>
            links.filter((a) => a.getBoundingClientRect().height < min).map((a) => a.textContent),
          TOUCH_TARGET,
        );
      expect(small, `small buttons on ${id}`).toEqual([]);
    }

    await page.locator('#os-menu-toggle').tap();
    const heights = await page
      .locator('#os-menu-toggle, .os-dock-btn')
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(TOUCH_TARGET);
  });
}

import { test, expect, expectScreen, SCREENS } from './fixtures';

// Page sizes Safari gives a site on iPhone Duo, with its toolbars showing.
const POSES = {
  'closed upright': { width: 382, height: 580 },
  'closed sideways': { width: 594, height: 368 },
  'open upright': { width: 669, height: 867 },
  'open sideways': { width: 951, height: 585 },
};

const TOUCH_TARGET = 44;
// Fully visible, give or take rounding: WebKit reports 0.99996 for boxes at fractional positions.
const FULLY = 0.99;

for (const [pose, size] of Object.entries(POSES)) {
  test.describe(`iPhone Duo, ${pose}`, () => {
    test.use({ viewport: size });

    test('every screen fits, with buttons big enough to tap', async ({ page }) => {
      await page.goto('/');
      for (const { id } of SCREENS) {
        await page.goto(`/#${id}`);
        await expectScreen(page, id);

        const overflow = await page
          .locator('.os-viewport')
          .evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(overflow, `${id} scrolls sideways`).toBe(0);

        const small = await page
          .locator(`[data-screen="${id}"] :is(.btn, .about-links a, .contact-links :is(a, button), .project-card-links a)`)
          .evaluateAll(
            (links, min) => links.filter((a) => a.getBoundingClientRect().height < min).map((a) => a.textContent),
            TOUCH_TARGET,
          );
        expect(small, `small buttons on ${id}`).toEqual([]);
      }
    });

    test('the avatar stays in the status bar and only speaks when asked', async ({ page }) => {
      await page.goto('/#work');
      await expectScreen(page, 'work');
      await expect(page.locator('#companion-bubble')).toBeHidden();

      const avatar = (await page.locator('#companion-avatar').boundingBox())!;
      const bar = (await page.locator('.os-statusbar').boundingBox())!;
      expect(avatar.y + avatar.height).toBeLessThanOrEqual(bar.y + bar.height);

      await page.locator('#companion-avatar').click();
      await expect(page.locator('#companion-bubble')).toBeVisible();
    });

    test('the Home buttons show without scrolling', async ({ page }) => {
      await page.goto('/');
      for (const button of await page.locator('.home-actions .btn').all()) {
        await expect(button).toBeInViewport({ ratio: FULLY });
      }
    });
  });
}

test.describe('iPhone Duo, open sideways', () => {
  test.use({ viewport: POSES['open sideways'] });

  test('all four Home stats show without scrolling', async ({ page }) => {
    await page.goto('/');
    const stats = page.locator('.stat-tile');
    await expect(stats).toHaveCount(4);
    await expect(stats.last()).toBeInViewport({ ratio: FULLY });
  });

  test('the School heading scrolls away', async ({ page }) => {
    await page.goto('/#education');
    await expectScreen(page, 'education');
    await page.locator('.os-viewport').evaluate((el) => el.scrollTo(0, 600));
    await expect(page.locator('.edu-header-sticky')).not.toBeInViewport();
  });
});

test.describe('iPhone Duo, open upright', () => {
  test.use({ viewport: POSES['open upright'] });

  test('projects sit in two columns', async ({ page }) => {
    await page.goto('/#projects');
    await expectScreen(page, 'projects');
    const [first, second] = await page
      .locator('.project-card')
      .evaluateAll((cards) => cards.slice(0, 2).map((card) => card.getBoundingClientRect().top));
    expect(second).toBe(first);
  });
});

test.describe('a regular phone held sideways', () => {
  test.use({ viewport: { width: 844, height: 340 } });

  test('the email button shows without scrolling', async ({ page }) => {
    await page.goto('/#contact');
    await expectScreen(page, 'contact');
    await expect(page.locator('#contact-open')).toBeInViewport({ ratio: FULLY });
  });
});

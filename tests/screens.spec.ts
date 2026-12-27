import { test, expect, expectScreen, SCREENS } from './fixtures';

for (const { id } of SCREENS) {
  test(`/#${id} opens the ${id} screen, and refresh keeps it`, async ({ page }) => {
    await page.goto(`/#${id}`);
    await expectScreen(page, id);
    await page.reload();
    await expectScreen(page, id);
  });
}

test('no hash and unknown hashes show Home', async ({ page }) => {
  await page.goto('/');
  await expectScreen(page, 'home');
  await page.goto('/#work');
  await expectScreen(page, 'work');
  await page.goto('/#nope');
  await expectScreen(page, 'home');
});

test('the Home button opens Work, and Back and Forward move between screens', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'VIEW WORK' }).click();
  await expect(page).toHaveURL(/#work$/);
  await expectScreen(page, 'work');
  await page.goBack();
  await expectScreen(page, 'home');
  await page.goForward();
  await expectScreen(page, 'work');
});

test('the page loads without script errors or missing files', async ({ page, baseURL }) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
  await page.goto('/');

  // Offscreen images are lazy, so request every local image and link directly.
  const paths = await page.evaluate(() => {
    const urls = [
      ...[...document.querySelectorAll('img')].map((img) => img.src),
      ...[...document.querySelectorAll('a')].map((a) => a.href),
    ];
    return [...new Set(urls.filter((url) => new URL(url).origin === location.origin).map((url) => url.split('#')[0]))];
  });
  expect(paths.some((path) => path.endsWith('.pdf')), 'the resume is linked').toBe(true);
  for (const path of paths) {
    const response = await page.request.get(path);
    if (!response.ok()) problems.push(`${response.status()} ${path.replace(baseURL!, '')}`);
  }
  expect(problems).toEqual([]);
});

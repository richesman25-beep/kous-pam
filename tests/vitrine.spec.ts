import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('shows both services and all imagery without scrolling sideways', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'La mobilité pensée pour Haïti.',
  );
  await page.getByRole('link', { name: 'Découvrir Moto et Taxi' }).click();
  await expect(page).toHaveURL(/#services$/);
  await expect(page.locator('#services article')).toHaveCount(2);
  await expect(page.locator('#services')).toContainText('KousPam Moto');
  await expect(page.locator('#services')).toContainText('KousPam Taxi');
  for (const vehicle of await page.locator('.offering img').all()) {
    await vehicle.scrollIntoViewIfNeeded();
  }
  await expect
    .poll(() =>
      page
        .locator('img')
        .evaluateAll((images) =>
          images.every(
            (image) =>
              image instanceof HTMLImageElement &&
              image.complete &&
              image.naturalWidth > 0,
          ),
        ),
    )
    .toBe(true);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(errors).toEqual([]);
});

test('persists the language and opens help with keyboard input', async ({
  page,
}) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Aller au contenu' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  await page.getByRole('button', { name: 'Kreyòl ayisyen' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ht');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Mobilite ki fèt pou Ayiti.',
  );
  const question = page.getByText('Èske mwen ka rezève yon kous?', {
    exact: true,
  });
  await question.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByText('Platfòm nan ap prepare.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Français' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
});

test('passes automated WCAG A and AA checks in both languages', async ({
  page,
}) => {
  await page.goto('/');
  for (const language of ['Français', 'Kreyòl ayisyen']) {
    await page.getByRole('button', { name: language }).click();
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(result.violations).toEqual([]);
  }
});

test('fits narrow and tablet layouts in both languages', async ({ page }) => {
  await page.goto('/');
  for (const language of ['Français', 'Kreyòl ayisyen']) {
    await page.getByRole('button', { name: language }).click();
    for (const width of [320, 768]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
});

test('selects the lightweight hero and defers service imagery on a compact display', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Mobile image selection');
  await page.goto('/');
  const hero = page.locator('.hero-image');
  await expect
    .poll(() =>
      hero.evaluate((element: HTMLImageElement) => element.currentSrc),
    )
    .toMatch(/hero-small\.webp$/);
  for (const vehicle of await page.locator('.offering img').all()) {
    await expect(vehicle).toHaveAttribute('loading', 'lazy');
  }
});

test('captures the delivery views', async ({ browser }, testInfo) => {
  const folder = process.env.KOUSPAM_CAPTURE_DIR;
  test.skip(
    !folder || testInfo.project.name !== 'desktop',
    'Optional delivery capture',
  );
  const views = [
    { name: 'desktop-fr', width: 1440, height: 960, mobile: false },
    { name: 'mobile-ht', width: 390, height: 844, mobile: true },
  ];
  for (const view of views) {
    const context = await browser.newContext({
      viewport: { width: view.width, height: view.height },
      isMobile: view.mobile,
      hasTouch: view.mobile,
    });
    const page = await context.newPage();
    await page.goto(new URL('/', testInfo.project.use.baseURL).href);
    if (view.mobile)
      await page.getByRole('button', { name: 'Kreyòl ayisyen' }).click();
    for (const vehicle of await page.locator('.offering img').all()) {
      await vehicle.scrollIntoViewIfNeeded();
      await vehicle.evaluate((image: HTMLImageElement) => image.decode());
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: `${folder}/${view.name}.png`,
      fullPage: true,
      animations: 'disabled',
    });
    await context.close();
  }
});

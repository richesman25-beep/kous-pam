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

const viewportWidths = [320, 360, 390, 412, 768, 1024, 1440, 1920];

test('fits the responsive matrix in both languages', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    'content',
    'width=device-width, initial-scale=1.0',
  );
  for (const language of ['Français', 'Kreyòl ayisyen']) {
    await page.getByRole('button', { name: language }).click();
    for (const width of viewportWidths) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      for (const target of await page
        .locator('.languages button, .menu-toggle:visible, .action')
        .all()) {
        const box = await target.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(box?.width).toBeGreaterThanOrEqual(44);
      }
    }
  }
});

test('opens and dismisses the mobile menu by touch and keyboard', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Mobile navigation');
  await page.goto('/');
  const toggle = page.locator('.menu-toggle');
  const nav = page.locator('#site-navigation');
  await expect(nav).toBeHidden();
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Tab');
  await expect(nav.getByRole('link', { name: 'Nos services' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(nav).toBeHidden();
  await expect(toggle).toBeFocused();
  await page.getByRole('button', { name: 'Kreyòl ayisyen' }).tap();
  await expect(toggle).toHaveAccessibleName('Louvri meni an');
  for (const [label, id] of [
    ['Sèvis nou yo', 'services'],
    ['Kijan sa fonksyone', 'fonctionnement'],
    ['Vin chofè', 'chauffeur'],
    ['Èd', 'aide'],
  ]) {
    await toggle.tap();
    await nav.getByRole('link', { name: label, exact: true }).tap();
    expect(new URL(page.url()).hash).toBe('#' + id);
    await expect(nav).toBeHidden();
    await expect(page.locator('#' + id)).toBeFocused();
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

test('uses a smaller hero variant on high-density phones', async ({
  browser,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== 'mobile',
    'High-density mobile image selection',
  );
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    deviceScaleFactor: 3,
  });
  try {
    const page = await context.newPage();
    await page.goto(new URL('/', testInfo.project.use.baseURL).href);
    await expect
      .poll(() =>
        page
          .locator('.hero-image')
          .evaluate((image: HTMLImageElement) => image.currentSrc),
      )
      .toMatch(/hero-mobile-hd\.webp$/);
  } finally {
    await context.close();
  }
});

test('captures the delivery views', async ({ browser }, testInfo) => {
  const folder = process.env.KOUSPAM_CAPTURE_DIR;
  test.skip(
    !folder || testInfo.project.name !== 'desktop',
    'Optional delivery capture',
  );
  const views = viewportWidths.map((width) => ({
    name: String(width),
    width,
    height: width <= 412 ? 844 : 960,
    mobile: width <= 768,
  }));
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
    if (view.width === 390) {
      await page.locator('.menu-toggle').tap();
      await page.screenshot({ path: `${folder}/390-menu-ht.png` });
    }
    await context.close();
  }
});

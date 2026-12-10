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

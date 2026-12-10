import { expect, test } from '@playwright/test';
import { defaultAdConfig, eligibleSlot } from '../src/ads/policy';

test('serves French and Creole documents with localized metadata and no Google advertising requests', async ({
  page,
  request,
}) => {
  const ads: string[] = [];
  page.on('request', (entry) => {
    const url = entry.url();
    if (/googlesyndication|doubleclick|googleadservices/i.test(url))
      ads.push(url);
  });
  for (const route of [
    '',
    'a-propos/',
    'contact/',
    'conditions/',
    'confidentialite/',
    'cookies/',
    'aide/',
    'magazine/',
  ]) {
    for (const language of ['fr', 'ht']) {
      const url = `/${language}/${route}`;
      const response = await page.goto(url);
      expect(response?.ok()).toBe(true);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const canonical = await page
        .locator('link[rel="canonical"]')
        .getAttribute('href');
      expect(new URL(canonical!).pathname).toBe(url);
      const alternate = language === 'fr' ? 'ht' : 'fr';
      const alternateUrl = await page
        .locator(`link[hreflang="${alternate}"][rel="alternate"]`)
        .getAttribute('href');
      expect(new URL(alternateUrl!).pathname).toBe(`/${alternate}/${route}`);
      await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(page.viewportSize()!.width);
      if (route === 'magazine/' || route === 'contact/') {
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
          'content',
          /noindex/,
        );
      }
    }
  }
  await page.goto('/ht/404/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/,
  );
  expect(ads).toEqual([]);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('/ht/aide/');
  expect(sitemap).not.toMatch(/magazine|contact|404/);
  expect(await (await request.get('/robots.txt')).text()).toContain(
    '/sitemap.xml',
  );
});

test('publishes home content with JavaScript disabled', async ({
  browser,
}, testInfo) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(new URL('/fr/', testInfo.project.use.baseURL).href);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /La mobilité/,
    );
    await page.getByRole('link', { name: 'Kreyòl ayisyen' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /Mobilite/,
    );
  } finally {
    await context.close();
  }
});

test('fails closed outside exact approved French article routes', () => {
  const path = '/fr/magazine/article-de-test/';
  const config = {
    enabled: true,
    ownerAuthorized: true,
    googleApproved: true,
    publisherId: `ca-pub-${'1'.repeat(16)}`,
    placements: {
      [path]: '123',
      '/fr/connexion/': '123',
      '/ht/magazine/article-de-test/': '123',
    },
  };
  expect(eligibleSlot(defaultAdConfig, 'fr', path)).toBeNull();
  expect(eligibleSlot(config, 'fr', path)).toBe('123');
  expect(
    eligibleSlot({ ...config, googleApproved: false }, 'fr', path),
  ).toBeNull();
  expect(
    eligibleSlot({ ...config, ownerAuthorized: false }, 'fr', path),
  ).toBeNull();
  expect(eligibleSlot(config, 'ht', path)).toBeNull();
  expect(eligibleSlot(config, 'fr', '/fr/connexion/')).toBeNull();
  expect(
    eligibleSlot(config, 'fr', '/ht/magazine/article-de-test/'),
  ).toBeNull();
  expect(eligibleSlot(config, 'fr', path + '?foo=1')).toBeNull();
  expect(eligibleSlot(config, 'fr', '/fr/magazine/autre/')).toBeNull();
});

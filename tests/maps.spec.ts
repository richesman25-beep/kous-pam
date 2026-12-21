import { expect, test } from '@playwright/test';

const a = [-72.33881, 18.54349];
const b = [-72.33278, 18.54694];
const c = [-72.33778, 18.52306];

test.beforeEach(async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.abort(),
  );
});

test('a road reference is suggested distinctly and requires explicit selection', async ({
  page,
}) => {
  await page.route('**/api/cartographie', (route) =>
    route.fulfill({
      json: { routing: true, geocoding: false, moto: true },
    }),
  );
  await page.goto('/fr/carte/');
  const destination = page.locator('.place-field').last();
  for (const [query, title] of [
    ['Grande Savane', 'Grande Savane · piste cartographiée'],
    ['Labadie', 'Labadie · Chemin de Fort Belly'],
    ['Bassin Bleu', 'Bassin Bleu · bureau d’information'],
  ]) {
    await destination.getByRole('searchbox').fill(query);
    await destination.getByRole('button', { name: 'Rechercher' }).click();
    await expect(
      destination.getByRole('button', { name: new RegExp(title) }),
    ).toContainText('Repère routier de remplacement');
    await expect(destination.locator('.place-value')).toHaveCount(0);
  }
  await destination
    .getByRole('button', { name: /Bassin Bleu · bureau d’information/ })
    .click();
  await expect(destination.locator('.place-value')).toContainText(
    'L’accès au lieu reste à vérifier',
  );
});

test('denied GPS leaves a searchable, bilingual map tool without advertising', async ({
  page,
}) => {
  const networks: string[] = [];
  page.on('request', (request) => networks.push(request.url()));
  await page.addInitScript(() => {
    Object.defineProperty(navigator.geolocation, 'watchPosition', {
      value: (
        _success: unknown,
        reject: (failure: { code: number }) => void,
      ) => {
        window.setTimeout(() => reject({ code: 1 }), 0);
        return 1;
      },
    });
  });
  await page.route('**/api/cartographie', (route) =>
    route.fulfill({
      json: { routing: false, geocoding: false, moto: false },
    }),
  );
  await page.goto('/fr/carte/');
  await page.getByRole('button', { name: 'Ma position comme départ' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Autorisation GPS refusée' }),
  ).toBeVisible();
  const field = page.locator('.place-field').first();
  await field.getByRole('searchbox').fill('maissade');
  await field.getByRole('button', { name: 'Rechercher' }).click();
  await field
    .getByRole('button', { name: 'Maïssade · Centre' })
    .first()
    .click();
  await expect(field.locator('.place-value')).toContainText('Maïssade');
  await field.getByRole('button', { name: 'Chercher le nom du lieu' }).click();
  await expect(field.locator('.place-value')).toContainText('Près de Maïssade');
  await expect(page.getByRole('radio', { name: 'Moto' })).toBeDisabled();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/,
  );
  await page.getByRole('link', { name: 'Kreyòl ayisyen' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Kat ak trajè',
  );
  expect(
    networks.some((url) =>
      /googlesyndication|doubleclick|googleadservices/i.test(url),
    ),
  ).toBe(false);
});

test('approved GPS sets a departure, routing follows destination changes and shows the real profile', async ({
  page,
  context,
}) => {
  const requests: {
    action: string;
    from?: number[];
    to?: number[];
    mode?: string;
  }[] = [];
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({
    longitude: a[0]!,
    latitude: a[1]!,
    accuracy: 24,
  });
  await page.route('**/api/cartographie', async (route) => {
    const body = route.request().postDataJSON();
    requests.push(body);
    if (body.action === 'capabilities')
      return route.fulfill({
        json: { routing: true, geocoding: true, moto: true },
      });
    if (body.action === 'search')
      return route.fulfill({
        json: {
          places: [
            { coords: b, label: 'Poste Marchand', source: 'geoapify' },
            { coords: c, label: 'Carrefour Feuilles', source: 'geoapify' },
          ],
        },
      });
    if (body.action === 'route')
      return route.fulfill({
        json: {
          segments: [[body.from, body.to]],
          meters: body.to[1] === b[1] ? 1033 : 2875,
          seconds: 319,
          provider: 'valhalla',
          mode: body.mode,
        },
      });
    throw new Error('Unexpected map request');
  });
  await page.goto('/fr/carte/');
  expect(requests.some(({ action }) => action === 'route')).toBe(false);
  await page.getByRole('button', { name: 'Ma position comme départ' }).click();
  await expect(page.locator('.place-value').first()).toContainText(
    'Ma position',
  );
  await expect(page.getByText('Précision GPS ±24 m')).toBeVisible();
  const field = page.locator('.place-field').last();
  const choose = async (label: string) => {
    const change = field.getByRole('button', { name: 'Changer de lieu' });
    if (await change.isVisible()) await change.click();
    await field.getByRole('searchbox').fill(label);
    await field.getByRole('button', { name: 'Rechercher' }).click();
    await field.getByRole('button', { name: label }).click();
  };
  await choose('Poste Marchand');
  await page.getByRole('radio', { name: 'Moto' }).check();
  await page.getByRole('button', { name: 'Calculer l’itinéraire' }).click();
  await expect(page.locator('.trip-result')).toContainText('Moto · Valhalla');
  await expect(page.locator('.trip-result')).toContainText(
    /1[,.]0?\s*km|1\s*km/,
  );
  await choose('Carrefour Feuilles');
  await expect(page.locator('.trip-result')).toContainText(/2[,.]9 km/);
  expect(requests.filter(({ action }) => action === 'route')).toMatchObject([
    { from: a, to: b, mode: 'moto' },
    { from: a, to: c, mode: 'moto' },
  ]);
});

test('live GPS is opt-in, marks the real position and leaves the chosen departure fixed', async ({
  page,
  context,
}) => {
  const actions: string[] = [];
  const cayes = { longitude: -73.74948, latitude: 18.19199, accuracy: 24 };
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(cayes);
  await page.addInitScript(() => {
    const gps = navigator.geolocation;
    const start = gps.watchPosition.bind(gps);
    const stop = gps.clearWatch.bind(gps);
    gps.watchPosition = (success, error, options) => {
      document.documentElement.dataset.gpsOptions = JSON.stringify(options);
      return start(success, error, options);
    };
    gps.clearWatch = (id) => {
      document.documentElement.dataset.gpsStopped = String(id);
      stop(id);
    };
  });
  await page.route('https://tiles.openfreemap.org/styles/liberty', (route) =>
    route.fulfill({
      json: {
        version: 8,
        sources: {},
        layers: [
          {
            id: 'test-background',
            type: 'background',
            paint: { 'background-color': '#eee' },
          },
        ],
      },
    }),
  );
  await page.route('**/api/cartographie', (route) => {
    const body = route.request().postDataJSON();
    actions.push(body.action);
    if (body.action === 'route') {
      expect(body.from).toEqual([cayes.longitude, cayes.latitude]);
      return route.fulfill({
        json: {
          segments: [[body.from, body.to]],
          meters: 1194,
          seconds: 115,
          provider: 'geoapify',
          mode: 'car',
        },
      });
    }
    return route.fulfill({
      json: { routing: true, geocoding: true, moto: true },
    });
  });
  await page.goto('/fr/carte/');
  const state = page.locator('html');
  const dot = page.getByRole('img', { name: 'Position GPS actuelle' });
  const pin = page.getByRole('img', { name: 'Point de départ' });
  const center = page.getByRole('button', { name: 'Recentrer sur moi' });
  await expect(page.getByRole('button', { name: 'Zoom avant' })).toBeVisible();
  await expect(state).not.toHaveAttribute('data-gps-options');
  await expect(dot).toHaveCount(0);
  await center.click();
  await expect(state).toHaveAttribute(
    'data-gps-options',
    /"enableHighAccuracy":true/,
  );
  await expect(state).toHaveAttribute('data-gps-options', /"maximumAge":0/);
  await expect(dot).toBeVisible();
  await expect(pin).toHaveCount(0);
  await expect(page.getByText('Précision GPS ±24 m')).toBeVisible();

  const map = page.locator('.map-view');
  const offset = async () => {
    const box = await map.boundingBox();
    const position = await dot.boundingBox();
    if (!box || !position) throw new Error('Map or GPS position missing');
    return Math.hypot(
      position.x + position.width / 2 - box.x - box.width / 2,
      position.y + position.height / 2 - box.y - box.height / 2,
    );
  };
  await expect.poll(offset).toBeLessThan(2);
  await page.getByRole('button', { name: 'Ma position comme départ' }).click();
  await expect(pin).toBeVisible();
  const departure = page.locator('.place-value').first();
  await expect(departure).toContainText('18.19199, -73.74948');

  await context.setGeolocation({
    ...cayes,
    longitude: -73.74918,
    accuracy: 19,
  });
  await expect(page.getByText('Précision GPS ±19 m')).toBeVisible();
  await expect.poll(offset).toBeGreaterThan(10);
  await expect(departure).toContainText('18.19199, -73.74948');
  await center.click();
  await expect.poll(offset).toBeLessThan(2);
  expect(actions).toEqual(['capabilities']);

  const destination = page.locator('.place-field').last();
  await destination.getByText('Entrer les coordonnées').click();
  await destination.getByLabel('Latitude').fill('18.1861');
  await destination.getByLabel('Longitude').fill('-73.75293');
  await destination.getByRole('button', { name: 'Confirmer ce point' }).click();
  await page.getByRole('button', { name: 'Calculer l’itinéraire' }).click();
  await expect(page.locator('.trip-result')).toContainText('Geoapify');
  await center.click();
  await expect.poll(offset).toBeLessThan(2);
  await expect(page.locator('.trip-result')).toBeVisible();

  await page.getByRole('button', { name: 'Arrêter le GPS' }).click();
  await expect(state).toHaveAttribute('data-gps-stopped', /\d+/);
  await expect(dot).toHaveCount(0);
  await expect(pin).toBeVisible();
  await state.evaluate((element) => delete element.dataset.gpsStopped);
  await center.click();
  await expect(dot).toBeVisible();
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pagehide', { persisted: true }),
    ),
  );
  await expect(state).toHaveAttribute('data-gps-stopped', /\d+/);
  await expect(dot).toHaveCount(0);
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
});

test('an inaccurate GPS fix stays unconfirmed and an unknown place is visible', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({
    longitude: a[0]!,
    latitude: a[1]!,
    accuracy: 520,
  });
  await page.route('**/api/cartographie', (route) =>
    route.fulfill({ json: { routing: false, geocoding: false, moto: false } }),
  );
  await page.goto('/fr/carte/');
  await page.getByRole('button', { name: 'Ma position comme départ' }).click();
  await expect(
    page.getByText('Le GPS est trop imprécis', { exact: false }),
  ).toBeVisible();
  await expect(page.locator('.place-value')).toHaveCount(0);
  await page.getByRole('searchbox').first().fill('zzffghostw123');
  await page.getByRole('button', { name: 'Rechercher' }).first().click();
  await expect(
    page.getByText('Aucun lieu trouvé', { exact: false }),
  ).toBeVisible();
});

test('manual choices show slow, quota and no-route failures without any itinerary metrics', async ({
  page,
}) => {
  let calls = 0;
  let releaseTimeout!: () => void;
  const slow = new Promise<void>((resolve) => {
    releaseTimeout = resolve;
  });
  await page.route('**/api/cartographie', async (route) => {
    const { action } = route.request().postDataJSON();
    if (action === 'capabilities')
      return route.fulfill({
        json: { routing: true, geocoding: false, moto: false },
      });
    calls++;
    if (calls === 1) {
      await slow;
      return route.fulfill({ status: 504, json: { error: 'timeout' } });
    }
    if (calls === 2) return route.fulfill({ status: 429, body: 'too many' });
    if (calls === 3)
      return route.fulfill({ status: 503, json: { error: 'unavailable' } });
    return route.fulfill({ status: 422, json: { error: 'no_route' } });
  });
  await page.goto('/fr/carte/');
  for (const [index, coords] of [a, c].entries()) {
    const field = page.locator('.place-field').nth(index);
    await field.getByText('Entrer les coordonnées').click();
    await field.getByLabel('Latitude').fill(String(coords[1]));
    await field.getByLabel('Longitude').fill(String(coords[0]));
    await field.getByRole('button', { name: 'Confirmer ce point' }).click();
  }
  await page.getByRole('button', { name: 'Calculer l’itinéraire' }).click();
  await expect(page.getByText('Calcul de l’itinéraire…')).toBeVisible();
  releaseTimeout();
  await expect(page.getByRole('alert')).toContainText('prend trop de temps');
  for (const message of [
    'limite de requêtes',
    'momentanément indisponible',
    'Aucun itinéraire routier',
  ]) {
    await page.getByRole('button', { name: 'Réessayer', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(page.locator('.trip-result')).toHaveCount(0);
  }
});

test('French and Creole map layouts fit the eight target widths', async ({
  page,
}) => {
  await page.route('**/api/cartographie', (route) =>
    route.fulfill({ json: { routing: true, geocoding: false, moto: true } }),
  );
  for (const language of ['fr', 'ht']) {
    await page.goto(`/${language}/carte/`);
    for (const width of [320, 360, 390, 412, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
    }
  }
});

test('Galaxy A16-sized portrait layouts give the map priority and link directly to the form', async ({
  page,
}) => {
  await page.route('**/api/cartographie', (route) =>
    route.fulfill({ json: { routing: false, geocoding: false, moto: false } }),
  );
  for (const [language, label] of [
    ['fr', 'Préparer un trajet'],
    ['ht', 'Prepare yon trajè'],
  ]) {
    await page.setViewportSize({ width: 384, height: 832 });
    await page.goto(`/${language}/carte/`);
    const map = page.locator('.map-canvas').first();
    await expect(map).toBeVisible();
    await expect
      .poll(async () => (await map.boundingBox())?.y ?? 999)
      .toBeLessThan(240);
    await expect
      .poll(async () => (await map.boundingBox())?.height ?? 0)
      .toBeGreaterThanOrEqual(390);
    await page.getByRole('link', { name: label }).click();
    await expect(page.getByRole('region', { name: label })).toBeInViewport();
    await expect(page).toHaveURL(/#preparer-trajet$/);
  }
});

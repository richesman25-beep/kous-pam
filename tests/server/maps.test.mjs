import assert from 'node:assert/strict';
import test from 'node:test';
import { handleMaps } from '../../server/maps.mjs';
import { inHaiti, proximity } from '../../src/map/geo.mjs';

const { Request, Response, DOMException } = globalThis;

const site = 'https://kouspam.example.test';
const guardOrigin = 'https://valhalla.example.test';
const guardToken = 'fixture_route_guard_token_for_tests_only';
const env = {
  KOUSPAM_MAP_ORIGIN: site,
  KOUSPAM_VALHALLA_ORIGIN: guardOrigin,
  KOUSPAM_VALHALLA_TOKEN: guardToken,
  KOUSPAM_MAP_ALLOW_MANAGED_API: '1',
  KOUSPAM_MAP_ROUTER: 'geoapify',
  KOUSPAM_GEOAPIFY_KEY: 'geoapify_fixture_only',
};
const guarded = (data, status = 200, headers = {}) =>
  Response.json(data, {
    status,
    headers: { 'X-KousPam-Routing-Guard': 'v1', ...headers },
  });
const withReservation = (provider) => (url, init) => {
  if (url.origin === guardOrigin && url.pathname === '/v1/reserve') {
    assert.equal(init.headers.Authorization, `Bearer ${guardToken}`);
    return guarded({ ok: true });
  }
  return provider(url, init);
};
const a = [-72.33881, 18.54349];
const c = [-72.33278, 18.54694];
const line = [a, [-72.33705, 18.54695], c];
const meters = proximity(line[0], line[1]) + proximity(line[1], line[2]);
const fakeRoute = {
  features: [
    {
      geometry: { type: 'MultiLineString', coordinates: [line] },
      properties: { distance: meters, time: 95 },
    },
  ],
};
const upstreamNotAllowed = () => assert.fail('unexpected provider call');
const request = (data, origin = site) =>
  new Request(site + '/api/cartographie', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
const route = { action: 'route', from: a, to: c, mode: 'car' };

test('the country boundary includes Cap-Haïtien’s coastal points and excludes the Dominican Republic', () => {
  assert.equal(inHaiti([-72.19815, 19.75938]), true);
  assert.equal(inHaiti([-72.19665, 19.76632]), true);
  assert.equal(inHaiti([-69.93, 18.48]), false);
});

test('maps reject cross-origin, out-of-country and oversized input before any provider call', async () => {
  const cases = [
    [request(route, 'https://other.example.test'), 403, 'invalid'],
    [request({ ...route, to: [-69.93, 18.48] }), 422, 'outside'],
    [request({ ...route, to: [18.54694, -72.33278] }), 422, 'outside'],
    [request({ ...route, to: a }), 422, 'same_point'],
    [request({ action: 'search', query: 'x'.repeat(3000) }), 400, 'invalid'],
    [request({ ...route, mode: 'moto' }), 422, 'unsupported_mode'],
    [request({ ...route, mode: 'hike' }), 400, 'invalid'],
  ];
  for (const [req, status, error] of cases) {
    const result = await handleMaps(req, env, upstreamNotAllowed);
    assert.equal(result.status, status);
    assert.deepEqual(await result.json(), { error });
    assert.match(result.headers.get('cache-control'), /private, no-store/);
  }
});

test('routing forwards to Geoapify server-side and returns only the actual geometry, distance and duration', async () => {
  const response = await handleMaps(
    request(route),
    env,
    withReservation((url, options) => {
      assert.equal(url.origin, 'https://api.geoapify.com');
      assert.equal(url.searchParams.get('mode'), 'drive');
      assert.equal(
        url.searchParams.get('waypoints'),
        '18.54349,-72.33881|18.54694,-72.33278',
      );
      assert.equal(url.searchParams.get('apiKey'), env.KOUSPAM_GEOAPIFY_KEY);
      assert.equal(options.redirect, 'error');
      return Response.json(fakeRoute);
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    segments: [line],
    meters,
    seconds: 95,
    mode: 'car',
    provider: 'geoapify',
  });
});

test('a missing, displaced or implausible route never becomes a straight line or a distance estimate', async () => {
  for (const output of [
    { features: [] },
    { features: [{ properties: { distance: meters, time: 50 } }] },
    {
      features: [
        {
          geometry: { type: 'LineString', coordinates: [a, [-72.35, 18.55]] },
          properties: { distance: 1250, time: 200 },
        },
      ],
    },
    {
      features: [
        {
          ...fakeRoute.features[0],
          properties: { distance: 12000, time: 200 },
        },
      ],
    },
  ]) {
    const response = await handleMaps(
      request(route),
      env,
      withReservation(() => Response.json(output)),
    );
    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { error: 'no_route' });
  }
});

test('Valhalla outages can switch profiles only via the same guard, and a quota cannot be bypassed', async () => {
  const calls = [];
  const settings = {
    ...env,
    KOUSPAM_MAP_ROUTER: 'valhalla',
    KOUSPAM_MOTO_ROUTING: '1',
  };
  const response = await handleMaps(
    request({ ...route, mode: 'moto' }),
    settings,
    (url, init) => {
      calls.push(url.pathname);
      if (url.pathname === '/v1/itinerary') {
        assert.equal(init.method, 'POST');
        assert.equal(init.headers.Authorization, `Bearer ${guardToken}`);
        assert.equal(JSON.parse(init.body).costing, 'motorcycle');
        return guarded({}, 503);
      }
      if (url.pathname === '/v1/reserve') return guarded({ ok: true });
      assert.equal(url.searchParams.get('mode'), 'motorcycle');
      return Response.json(fakeRoute);
    },
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).mode, 'moto');
  assert.deepEqual(calls, ['/v1/itinerary', '/v1/reserve', '/v1/routing']);

  const limited = await handleMaps(request(route), settings, (url) => {
    assert.equal(url.pathname, '/v1/itinerary');
    return guarded({ error: 'quota' }, 429, { 'Retry-After': '14321' });
  });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('Retry-After'), '14321');

  const noRoute = await handleMaps(request(route), settings, (url) => {
    assert.equal(url.hostname, 'valhalla.example.test');
    return guarded({ error_code: 442 }, 400);
  });
  assert.equal(noRoute.status, 422);
});

test('disabled managed APIs and missing or invalid quota guards fail closed', async () => {
  const noGuard = await handleMaps(
    request(route),
    { ...env, KOUSPAM_VALHALLA_TOKEN: '' },
    upstreamNotAllowed,
  );
  assert.equal(noGuard.status, 503);
  assert.deepEqual(await noGuard.json(), { error: 'not_configured' });
  const noManaged = await handleMaps(
    request({ action: 'search', query: 'Hinche' }),
    { ...env, KOUSPAM_MAP_ALLOW_MANAGED_API: '0' },
    upstreamNotAllowed,
  );
  assert.equal(noManaged.status, 503);
  const invalidGuard = await handleMaps(request(route), env, (url) => {
    assert.equal(url.pathname, '/v1/reserve');
    return guarded({}, 503);
  });
  assert.equal(invalidGuard.status, 503);
  const rawEngine = await handleMaps(
    request(route),
    { ...env, KOUSPAM_MAP_ALLOW_MANAGED_API: '0' },
    (url) => {
      assert.equal(url.pathname, '/v1/itinerary');
      return Response.json({ trip: {} });
    },
  );
  assert.equal(rawEngine.status, 503);
});

test('the gateway propagates quota, timeout, outage and missing configuration without leaking provider details', async () => {
  for (const [response, status, error] of [
    [() => Response.json({ apiKey: 'private' }, { status: 429 }), 429, 'quota'],
    [
      () => {
        throw new DOMException('private', 'TimeoutError');
      },
      504,
      'timeout',
    ],
    [
      () => Response.json({ detail: 'private' }, { status: 502 }),
      503,
      'unavailable',
    ],
  ]) {
    const output = await handleMaps(
      request(route),
      env,
      withReservation(response),
    );
    assert.equal(output.status, status);
    assert.deepEqual(await output.json(), { error });
  }
  const output = await handleMaps(
    request(route),
    { KOUSPAM_MAP_ORIGIN: site },
    upstreamNotAllowed,
  );
  assert.equal(output.status, 503);
  assert.deepEqual(await output.json(), { error: 'not_configured' });
});

test('search and reverse geocoding ignore foreign features and distant reverse results', async () => {
  const row = (coords, label, country = 'ht') => ({
    geometry: { coordinates: coords },
    properties: { formatted: label, country_code: country },
  });
  const provider = (url) => {
    assert.equal(url.searchParams.get('filter'), 'countrycode:ht');
    return Response.json({
      features: [
        row(a, 'Port-au-Prince'),
        row([-72, 19], 'Autre commune'),
        row([-69.93, 18.48], 'Santo Domingo', 'do'),
      ],
    });
  };
  const search = await handleMaps(
    request({ action: 'search', query: 'Port-au-Prince' }),
    env,
    withReservation(provider),
  );
  assert.equal((await search.json()).places.length, 2);
  const reverse = await handleMaps(
    request({ action: 'reverse', coords: a }),
    env,
    withReservation(provider),
  );
  assert.deepEqual((await reverse.json()).places, [
    { coords: a, label: 'Port-au-Prince', source: 'geoapify' },
  ]);
});

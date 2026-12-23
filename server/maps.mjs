import { inHaiti, proximity } from '../src/map/geo.mjs';
import { boundedJson, mapProviders, origin } from './map-providers.mjs';

const { Response, fetch } = globalThis;

const statusByError = {
  invalid: 400,
  outside: 422,
  same_point: 422,
  no_route: 422,
  unsupported_mode: 422,
  quota: 429,
  timeout: 504,
  unavailable: 503,
  not_configured: 503,
};

function reply(status, body, retryAfter = 60) {
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
  };
  if (status === 429) headers['Retry-After'] = String(retryAfter);
  if (status === 405) headers.Allow = 'POST';
  return Response.json(body, { status, headers });
}

export async function handleMaps(request, env, fetcher = fetch) {
  if (request.method !== 'POST') return reply(405, { error: 'invalid' });
  const ownOrigin = origin(
    env.KOUSPAM_MAP_ORIGIN || env.KOUSPAM_AUTH_ORIGIN,
    env.KOUSPAM_MAP_LOCAL === '1',
  );
  if (!ownOrigin) return reply(503, { error: 'not_configured' });
  if (
    request.headers.get('origin') !== ownOrigin ||
    request.headers.get('sec-fetch-site') === 'cross-site' ||
    request.headers.get('content-type')?.split(';')[0].trim() !==
      'application/json'
  ) {
    return reply(403, { error: 'invalid' });
  }
  let body;
  try {
    body = await boundedJson(request.body, 2048);
  } catch {
    return reply(400, { error: 'invalid' });
  }
  const providers = mapProviders(env, fetcher);
  try {
    switch (body?.action) {
      case 'capabilities':
        return reply(200, providers.capability);
      case 'search': {
        const query =
          typeof body.query === 'string'
            ? body.query.trim().replace(/\s+/g, ' ')
            : '';
        if (
          query.length < 2 ||
          query.length > 120 ||
          /[\p{Cc}\p{Cf}]/u.test(query)
        )
          return reply(400, { error: 'invalid' });
        if (!providers.search) return reply(503, { error: 'not_configured' });
        return reply(200, { places: await providers.search(query) });
      }
      case 'reverse':
        if (!inHaiti(body.coords)) return reply(422, { error: 'outside' });
        return reply(200, { places: await providers.reverse(body.coords) });
      case 'route':
        if (!['car', 'moto'].includes(body.mode))
          return reply(400, { error: 'invalid' });
        if (!inHaiti(body.from) || !inHaiti(body.to))
          return reply(422, { error: 'outside' });
        if (proximity(body.from, body.to) < 12)
          return reply(422, { error: 'same_point' });
        return reply(200, await providers.route(body.from, body.to, body.mode));
      default:
        return reply(400, { error: 'invalid' });
    }
  } catch (error) {
    const known = Object.hasOwn(statusByError, error?.code);
    return reply(
      known ? statusByError[error.code] : 503,
      { error: known ? error.code : 'unavailable' },
      error?.retryAfter,
    );
  }
}

import { URL, URLSearchParams } from 'node:url';
import { TextDecoder } from 'node:util';
import { inHaiti, point, proximity, withinRoadArea } from '../src/map/geo.mjs';

const { AbortSignal } = globalThis;

export class MapProblem extends Error {
  constructor(code, retryAfter) {
    super(code);
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export async function boundedJson(stream, maxBytes) {
  let count = 0;
  let text = '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for await (const chunk of stream ?? []) {
    count += chunk.byteLength;
    if (count > maxBytes) throw new MapProblem('invalid');
    text += decoder.decode(chunk, { stream: true });
  }
  return JSON.parse(text + decoder.decode());
}

async function upstream(
  fetcher,
  url,
  init,
  { guarded = false, timeout = 6500 } = {},
) {
  try {
    const response = await fetcher(url, {
      ...init,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(timeout),
    });
    if (guarded && response.headers.get('X-KousPam-Routing-Guard') !== 'v1') {
      throw new MapProblem('unavailable');
    }
    if (response.status === 429) {
      const header = response.headers.get('Retry-After');
      const seconds = /^\d{1,5}$/.test(header ?? '')
        ? Math.min(86400, Math.max(1, Number(header)))
        : 60;
      throw new MapProblem('quota', seconds);
    }
    if (![200, 400, 404, 422].includes(response.status))
      throw new MapProblem('unavailable');
    return {
      status: response.status,
      data: await boundedJson(response.body, 2_000_000),
    };
  } catch (error) {
    if (error instanceof MapProblem && error.code === 'quota') throw error;
    throw new MapProblem(
      error?.name === 'TimeoutError' ? 'timeout' : 'unavailable',
    );
  }
}

function validateRoute(segments, meters, seconds, from, to) {
  if (
    !Array.isArray(segments) ||
    segments.length === 0 ||
    segments.length > 20 ||
    !Number.isFinite(meters) ||
    meters <= 0 ||
    !Number.isFinite(seconds) ||
    seconds <= 0
  ) {
    throw new MapProblem('no_route');
  }
  let traveled = 0;
  let vertices = 0;
  let previous;
  for (const line of segments) {
    if (!Array.isArray(line) || line.length < 2)
      throw new MapProblem('no_route');
    vertices += line.length;
    if (vertices > 22000 || !line.every(withinRoadArea))
      throw new MapProblem('no_route');
    if (previous && proximity(previous, line[0]) > 35)
      throw new MapProblem('no_route');
    for (let i = 1; i < line.length; i++) {
      const step = proximity(line[i - 1], line[i]);
      if (step > 6500) throw new MapProblem('no_route');
      traveled += step;
    }
    previous = line.at(-1);
  }
  if (
    proximity(from, segments[0][0]) > 180 ||
    proximity(to, previous) > 180 ||
    traveled <= 0 ||
    Math.abs(meters - traveled) > Math.max(90, meters * 0.3)
  ) {
    throw new MapProblem('no_route');
  }
  return { segments, meters, seconds };
}

function decodeShape(shape) {
  if (shape?.type === 'LineString') return shape.coordinates;
  if (typeof shape !== 'string' || shape.length > 180000)
    throw new MapProblem('no_route');
  let index = 0;
  let lat = 0;
  let lon = 0;
  const line = [];
  function delta() {
    let value = 0;
    for (let shift = 0; shift <= 25; shift += 5) {
      const next = shape.charCodeAt(index++) - 63;
      if (!(next >= 0 && next <= 63)) break;
      value += (next & 31) * 2 ** shift;
      if (next < 32) return value % 2 ? -(value + 1) / 2 : value / 2;
    }
    throw new MapProblem('no_route');
  }
  while (index < shape.length) {
    lat += delta();
    lon += delta();
    line.push([lon / 1e6, lat / 1e6]);
  }
  return line;
}

function geoapify(key, fetcher, reserve) {
  async function call(operation, path, params) {
    await reserve(operation);
    const url = new URL(path, 'https://api.geoapify.com');
    url.search = new URLSearchParams({ ...params, apiKey: key });
    return upstream(fetcher, url);
  }
  async function places(operation, path, params) {
    const { status, data } = await call(operation, path, {
      ...params,
      format: 'geojson',
      lang: 'fr',
      filter: 'countrycode:ht',
    });
    if (status !== 200 || !Array.isArray(data.features))
      throw new MapProblem('unavailable');
    return data.features
      .flatMap((item) => {
        const coords = item.geometry?.coordinates;
        const label = item.properties?.formatted;
        return item.properties?.country_code === 'ht' &&
          inHaiti(coords) &&
          typeof label === 'string' &&
          label.trim()
          ? [{ coords, label: label.trim().slice(0, 160), source: 'geoapify' }]
          : [];
      })
      .slice(0, 6);
  }
  return {
    search: (query) =>
      places('geocode_search', '/v1/geocode/search', {
        text: query,
        limit: '6',
      }),
    reverse: (coords) =>
      places('geocode_reverse', '/v1/geocode/reverse', {
        lon: coords[0],
        lat: coords[1],
        limit: '3',
      }),
    async route(from, to, mode) {
      const profile = mode === 'moto' ? 'motorcycle' : 'drive';
      const { status, data } = await call('route_pair', '/v1/routing', {
        waypoints: [from, to].map(([lon, lat]) => `${lat},${lon}`).join('|'),
        mode: profile,
      });
      if (
        status === 404 ||
        (status === 400 &&
          typeof data?.message === 'string' &&
          data.message.startsWith('No suitable edges near location.')) ||
        (status === 200 &&
          Array.isArray(data.features) &&
          data.features.length === 0)
      ) {
        throw new MapProblem('no_route');
      }
      if (status !== 200) throw new MapProblem('unavailable');
      const feature = data.features?.[0];
      const modeReported = data.properties?.mode ?? feature?.properties?.mode;
      if (modeReported !== profile) throw new MapProblem('no_route');
      const geometry = feature?.geometry;
      const lines =
        geometry?.type === 'MultiLineString'
          ? geometry.coordinates
          : geometry?.type === 'LineString'
            ? [geometry.coordinates]
            : [];
      return {
        ...validateRoute(
          lines,
          feature?.properties?.distance,
          feature?.properties?.time,
          from,
          to,
        ),
        provider: 'geoapify',
      };
    },
  };
}

export function geoapifyQuota(env, fetcher) {
  const quotaOrigin = origin(
    env.KOUSPAM_GEOAPIFY_QUOTA_URL,
    env.KOUSPAM_MAP_LOCAL === '1',
  );
  const publicKey = env.KOUSPAM_GEOAPIFY_QUOTA_PUBLIC_KEY;
  const token = env.KOUSPAM_GEOAPIFY_QUOTA_TOKEN;
  if (
    !quotaOrigin ||
    !/^sb_publishable_[a-zA-Z0-9_-]{16,100}$/.test(publicKey ?? '') ||
    !/^[a-f0-9]{64}$/.test(token ?? '')
  ) {
    return null;
  }
  const url = new URL('/rest/v1/rpc/kouspam_reserve_geoapify', quotaOrigin);
  return async (operation) => {
    const { status, data } = await upstream(
      fetcher,
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: publicKey },
        body: JSON.stringify({ p_token: token, p_operation: operation }),
      },
      { timeout: 1800 },
    );
    if (status !== 200 || !Array.isArray(data) || data.length !== 1)
      throw new MapProblem('unavailable');
    const reservation = data[0];
    if (reservation?.allowed === true && reservation.retry_after === 0) return;
    if (
      reservation?.allowed === false &&
      Number.isInteger(reservation.retry_after) &&
      reservation.retry_after >= 1 &&
      reservation.retry_after <= 86400
    ) {
      throw new MapProblem('quota', reservation.retry_after);
    }
    throw new MapProblem('unavailable');
  };
}

function routingGuard(origin, token, fetcher) {
  return (path, body, timeout) =>
    upstream(
      fetcher,
      new URL(path, origin),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      },
      { guarded: true, timeout },
    );
}

function valhalla(guard) {
  return async (from, to, mode) => {
    const { status, data } = await guard('/v1/itinerary', {
      locations: [from, to].map(([lon, lat]) => ({ lat, lon })),
      costing: mode === 'moto' ? 'motorcycle' : 'auto',
    });
    if ([170, 171, 442, 443].includes(data.error_code))
      throw new MapProblem('no_route');
    if (status !== 200) throw new MapProblem('unavailable');
    const { summary, legs } = data.trip ?? {};
    const lines = Array.isArray(legs)
      ? legs.map(({ shape }) => decodeShape(shape))
      : [];
    return {
      ...validateRoute(lines, summary?.length * 1000, summary?.time, from, to),
      provider: 'valhalla',
    };
  };
}

export function origin(value, allowLocal = false) {
  try {
    const url = new URL(value);
    const local =
      allowLocal &&
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((!local && url.protocol !== 'https:') || url.href !== url.origin + '/')
      return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function mapProviders(env, fetcher) {
  const guardOrigin = origin(
    env.KOUSPAM_VALHALLA_ORIGIN,
    env.KOUSPAM_MAP_LOCAL === '1',
  );
  const token = env.KOUSPAM_VALHALLA_TOKEN;
  const guard =
    guardOrigin && /^[a-zA-Z0-9_-]{32,128}$/.test(token ?? '')
      ? routingGuard(guardOrigin, token, fetcher)
      : null;
  const key = env.KOUSPAM_GEOAPIFY_KEY;
  const reserve = geoapifyQuota(env, fetcher);
  const hosted =
    reserve &&
    env.KOUSPAM_MAP_ALLOW_MANAGED_API === '1' &&
    /^[a-zA-Z0-9_-]{16,100}$/.test(key ?? '')
      ? geoapify(key, fetcher, reserve)
      : null;
  const own = guard ? valhalla(guard) : null;
  const useHostedFirst = env.KOUSPAM_MAP_ROUTER !== 'valhalla';
  const ordered = useHostedFirst ? [hosted?.route, own] : [own, hosted?.route];
  const [first, backup] = ordered.filter(Boolean);
  const moto = Boolean(first && env.KOUSPAM_MOTO_ROUTING === '1');
  return {
    capability: { routing: Boolean(first), moto, geocoding: Boolean(hosted) },
    search: hosted?.search,
    async reverse(coords) {
      if (!hosted) throw new MapProblem('not_configured');
      return (await hosted.reverse(coords)).filter(
        (place) =>
          point(place.coords) && proximity(coords, place.coords) <= 250,
      );
    },
    async route(from, to, mode) {
      if (!first) throw new MapProblem('not_configured');
      if (mode === 'moto' && !moto) throw new MapProblem('unsupported_mode');
      try {
        return { ...(await first(from, to, mode)), mode };
      } catch (error) {
        if (!backup || !['timeout', 'unavailable'].includes(error.code))
          throw error;
        return { ...(await backup(from, to, mode)), mode };
      }
    },
  };
}

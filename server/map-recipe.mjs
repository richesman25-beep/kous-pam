import { Buffer } from 'node:buffer';
import { createHash, timingSafeEqual } from 'node:crypto';
import { boundedJson, geoapifyQuota, origin } from './map-providers.mjs';
import { handleMaps } from './maps.mjs';

const { Request, Response, URL, fetch } = globalThis;
const hexToken = /^[a-f0-9]{64}$/;

function reply(status, body, retryAfter) {
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow',
  };
  if (retryAfter) headers['Retry-After'] = String(retryAfter);
  return Response.json(body, { status, headers });
}

export async function handleMapRecipe(request, env, fetcher = fetch) {
  const preview = origin(env.KOUSPAM_RECIPE_ORIGIN);
  if (!preview || new URL(request.url).origin !== preview)
    return reply(404, { error: 'not_configured' });

  const previewEnv = {
    KOUSPAM_MAP_ORIGIN: preview,
    KOUSPAM_MAP_ALLOW_MANAGED_API: '0',
  };
  if (request.headers.get('X-KousPam-Recipe') !== '1')
    return handleMaps(request, previewEnv, fetcher);

  const bearer = request.headers
    .get('Authorization')
    ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  const digest = env.KOUSPAM_RECIPE_PROBE_DIGEST;
  if (
    request.method !== 'POST' ||
    request.headers.get('Content-Type') !== 'application/json' ||
    !bearer ||
    !hexToken.test(digest ?? '') ||
    !timingSafeEqual(
      createHash('sha256').update(bearer).digest(),
      Buffer.from(digest, 'hex'),
    )
  )
    return reply(404, { error: 'not_configured' });

  let body;
  try {
    body = await boundedJson(request.body, 1024);
  } catch {
    return reply(400, { error: 'invalid' });
  }
  if (!hexToken.test(body?.quotaToken ?? ''))
    return reply(400, { error: 'invalid' });
  const quotaEnv = {
    KOUSPAM_GEOAPIFY_QUOTA_URL: env.KOUSPAM_SUPABASE_URL,
    KOUSPAM_GEOAPIFY_QUOTA_PUBLIC_KEY: env.KOUSPAM_SUPABASE_PUBLIC_KEY,
    KOUSPAM_GEOAPIFY_QUOTA_TOKEN: body.quotaToken,
  };

  if (body.action === 'quota') {
    let rpcStatus;
    const reserve = geoapifyQuota(quotaEnv, async (url, init) => {
      const response = await fetcher(url, init);
      rpcStatus = response.status;
      return response;
    });
    if (!reserve) return reply(503, { error: 'not_configured' });
    try {
      await reserve('geocode_search');
      return reply(200, { allowed: true, rpcStatus });
    } catch (error) {
      if (rpcStatus === 401 || rpcStatus === 403)
        return reply(403, { allowed: false, rpcStatus });
      if (error.code === 'quota')
        return reply(429, { allowed: false, rpcStatus }, error.retryAfter);
      return reply(503, { error: 'unavailable' });
    }
  }

  if (body.action !== 'route' || env.KOUSPAM_RECIPE_ALLOW_MANAGED_API !== '1')
    return reply(404, { error: 'not_configured' });
  const { from, to, mode } = body;
  return handleMaps(
    new Request(request.url, {
      method: 'POST',
      headers: { Origin: preview, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'route', from, to, mode }),
    }),
    {
      ...previewEnv,
      ...quotaEnv,
      KOUSPAM_MAP_ALLOW_MANAGED_API: '1',
      KOUSPAM_GEOAPIFY_KEY: env.KOUSPAM_GEOAPIFY_KEY,
      KOUSPAM_MOTO_ROUTING: '1',
    },
    fetcher,
  );
}

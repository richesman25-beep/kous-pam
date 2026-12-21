import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { handleMapRecipe } from '../../server/map-recipe.mjs';

const { Request, Response } = globalThis;
const preview = 'https://deploy-preview-1--kouspam.example.test';
const proof = 'a'.repeat(64);
const quotaToken = 'b'.repeat(64);
const env = {
  KOUSPAM_RECIPE_ORIGIN: preview,
  KOUSPAM_RECIPE_PROBE_DIGEST: createHash('sha256').update(proof).digest('hex'),
  KOUSPAM_SUPABASE_URL: 'https://quota.example.test',
  KOUSPAM_SUPABASE_PUBLIC_KEY: 'sb_publishable_fixture_public_key',
  KOUSPAM_GEOAPIFY_KEY: 'fixture_managed_provider_key',
  KOUSPAM_MAP_ALLOW_MANAGED_API: '1',
};

function request(body, { host = preview, auth = proof, recipe = true } = {}) {
  return new Request(host + '/api/cartographie', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: host,
      ...(recipe
        ? { 'X-KousPam-Recipe': '1', Authorization: `Bearer ${auth}` }
        : {}),
    },
    body: JSON.stringify(body),
  });
}

test('preview keeps routing off for visitors and shields diagnostics even if another context enables Geoapify', async () => {
  const reject = () => assert.fail('unexpected upstream request');
  const capabilities = await handleMapRecipe(
    request({ action: 'capabilities' }, { recipe: false }),
    env,
    reject,
  );
  assert.deepEqual(await capabilities.json(), {
    routing: false,
    geocoding: false,
    moto: false,
  });
  for (const input of [
    request({ action: 'quota', quotaToken }, { auth: 'f'.repeat(64) }),
    request(
      { action: 'quota', quotaToken },
      { host: 'https://foreign.example.test' },
    ),
    request({ action: 'route', quotaToken }),
  ]) {
    const result = await handleMapRecipe(input, env, reject);
    assert.equal(result.status, 404);
    assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
  }
});

test('authorized quota diagnostics call only the shared RPC and return sanitized decisions', async () => {
  for (const sample of [
    {
      upstream: 200,
      vendorBody: [{ allowed: true, retry_after: 0 }],
      status: 200,
      rpcStatus: 200,
      allowed: true,
    },
    {
      upstream: 401,
      vendorBody: { code: '42501', message: quotaToken },
      status: 403,
      rpcStatus: 401,
      allowed: false,
    },
    {
      upstream: 200,
      vendorBody: [{ allowed: false, retry_after: 1 }],
      status: 429,
      rpcStatus: 200,
      allowed: false,
    },
  ]) {
    const result = await handleMapRecipe(
      request({ action: 'quota', quotaToken }),
      env,
      (url, init) => {
        assert.equal(
          url.origin + url.pathname,
          'https://quota.example.test/rest/v1/rpc/kouspam_reserve_geoapify',
        );
        assert.equal(init.headers.apikey, env.KOUSPAM_SUPABASE_PUBLIC_KEY);
        assert.equal(init.headers.Authorization, undefined);
        assert.deepEqual(JSON.parse(init.body), {
          p_token: quotaToken,
          p_operation: 'geocode_search',
        });
        return Response.json(sample.vendorBody, { status: sample.upstream });
      },
    );
    assert.equal(result.status, sample.status);
    assert.deepEqual(await result.json(), {
      allowed: sample.allowed,
      rpcStatus: sample.rpcStatus,
    });
    if (sample.status === 429)
      assert.equal(result.headers.get('Retry-After'), '1');
  }
});

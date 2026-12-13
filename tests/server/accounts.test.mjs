import assert from 'node:assert/strict';
import test from 'node:test';
import { handleAccount } from '../../server/accounts.mjs';

const { Request, Response } = globalThis;
const origin = 'https://staging.example.test';
const settings = {
  KOUSPAM_AUTH_ORIGIN: origin,
  KOUSPAM_SUPABASE_URL: 'https://provider.example.test',
  KOUSPAM_SUPABASE_PUBLIC_KEY: 'sb_publishable_unit_test',
};
const token = 'test.session.fixture.value';
const cookie = `__Host-kouspam-session=${token}`;
const confirmed = {
  email: 'user@example.test',
  email_confirmed_at: '2026-12-11',
};
const session = { access_token: token, expires_in: 7200, user: confirmed };

function request(data, { site = origin, sessionCookie, method = 'POST' } = {}) {
  const headers = { Origin: site, 'Content-Type': 'application/json' };
  if (sessionCookie) headers.Cookie = sessionCookie;
  return new Request(origin + '/api/compte', {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(data) : undefined,
  });
}

test('rejects unconfigured, cross-origin and unauthenticated requests before reaching the provider', async () => {
  const never = () => assert.fail('Unexpected provider request');
  assert.equal(
    (await handleAccount(request({ action: 'profile' }), {}, never)).status,
    503,
  );
  assert.equal(
    (
      await handleAccount(
        request({ action: 'driver' }, { site: 'https://other.example.test' }),
        settings,
        never,
      )
    ).status,
    403,
  );
  assert.equal(
    (await handleAccount(request({ action: 'users' }), settings, never)).status,
    401,
  );
  assert.equal(
    (await handleAccount(request({}, { method: 'GET' }), settings, never))
      .status,
    405,
  );
  assert.equal(
    (
      await handleAccount(
        request({ action: 'login', password: 'x'.repeat(5000) }),
        settings,
        never,
      )
    ).status,
    400,
  );
});

test('keeps provider tokens out of responses and caps the secure session cookie', async () => {
  const login = await handleAccount(
    request({
      action: 'login',
      email: confirmed.email,
      password: 'test-password-strong',
    }),
    settings,
    (url) => {
      assert.match(url, /grant_type=password/);
      return Response.json(session);
    },
  );
  assert.equal(login.status, 200);
  assert.match(
    login.headers.get('set-cookie'),
    /Max-Age=3600; Secure; HttpOnly; SameSite=Strict/,
  );
  assert.match(login.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await login.json(), { ok: true });
});

test('masks registration outcomes and discards client-supplied roles', async () => {
  const payload = {
    action: 'signup',
    email: confirmed.email,
    password: 'test-password-strong',
    language: 'ht',
    role: 'admin',
  };
  for (const status of [200, 422, 429]) {
    const answer = await handleAccount(
      request(payload),
      settings,
      (url, init) => {
        assert.match(decodeURIComponent(url), /\/ht\/compte\//);
        assert.deepEqual(JSON.parse(init.body).data, { language: 'ht' });
        return Response.json({}, { status });
      },
    );
    assert.equal(answer.status, 202);
    assert.equal(answer.headers.get('set-cookie'), null);
  }
});

test('rejects weak replacement passwords before consuming recovery links and revokes sessions after reset', async () => {
  const payload = {
    action: 'verify',
    mode: 'recovery',
    code: 'test_recovery_hash_fixture',
  };
  const weak = await handleAccount(
    request({ ...payload, password: 'short' }),
    settings,
    () => assert.fail(),
  );
  assert.equal(weak.status, 400);
  const called = [];
  const valid = await handleAccount(
    request({ ...payload, password: 'longer-test-password' }),
    settings,
    (url) => {
      called.push(new globalThis.URL(url).pathname);
      return url.endsWith('/verify')
        ? Response.json(session)
        : Response.json({ ok: true });
    },
  );
  assert.deepEqual(called, [
    '/auth/v1/verify',
    '/auth/v1/user',
    '/auth/v1/logout',
  ]);
  assert.equal(valid.status, 200);
  assert.match(valid.headers.get('set-cookie'), /Max-Age=0/);
});

test('uses the session identity and maps a database permission denial to 403', async () => {
  const result = await handleAccount(
    request({ action: 'users', role: 'admin' }, { sessionCookie: cookie }),
    settings,
    (url, init) => {
      assert.equal(init.headers.Authorization, `Bearer ${token}`);
      if (url.endsWith('/auth/v1/user')) return Response.json(confirmed);
      assert.match(url, /kouspam_admin_users$/);
      assert.deepEqual(JSON.parse(init.body), {});
      return Response.json({ details: 'internal' }, { status: 403 });
    },
  );
  assert.equal(result.status, 403);
  assert.deepEqual(await result.json(), { error: 'forbidden' });
});

test('local logout clears the cookie and reports an unconfirmed provider revocation', async () => {
  for (const status of [204, 401, 500]) {
    const response = await handleAccount(
      request({ action: 'logout' }, { sessionCookie: cookie }),
      settings,
      (url) => {
        assert.match(url, /logout\?scope=local$/);
        return new Response(null, { status });
      },
    );
    assert.match(response.headers.get('set-cookie'), /Max-Age=0/);
    assert.equal(response.status, status === 500 ? 503 : 200);
    if (status === 500)
      assert.deepEqual(await response.json(), { error: 'logout_unconfirmed' });
  }
});

test('SQL rejection of a revoked session clears the stale cookie on mutations', async () => {
  const response = await handleAccount(
    request({ action: 'driver' }, { sessionCookie: cookie }),
    settings,
    (url) =>
      url.endsWith('/auth/v1/user')
        ? Response.json(confirmed)
        : Response.json({ code: 'PT401' }, { status: 401 }),
  );
  assert.equal(response.status, 401);
  assert.match(response.headers.get('set-cookie'), /Max-Age=0/);
});

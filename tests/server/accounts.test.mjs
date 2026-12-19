import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { handleAccount } from '../../server/accounts.mjs';

const { Request, Response, DOMException } = globalThis;
const origin = 'https://staging.example.test';
const settings = {
  KOUSPAM_AUTH_ORIGIN: origin,
  KOUSPAM_SUPABASE_URL: 'https://provider.example.test',
  KOUSPAM_SUPABASE_PUBLIC_KEY: 'sb_publishable_unit_test',
};
const token = 'test.session.fixture.value';
const cookie = `__Host-kouspam-session=${token}`;
const fixtureUid = '9fdc49dc-44bf-48b8-9ca5-92b9ff10c973';
const factorId = '811a68d2-a332-46a7-b730-0368a25aff49';
const challengeId = '57a52bd4-de94-4f1c-9797-06c7d5c6c521';
const pending = { id: factorId, factor_type: 'totp', status: 'unverified' };
const trustedAal2Fixture = `test.${Buffer.from(JSON.stringify({ aal: 'aal2', sub: fixtureUid })).toString('base64url')}.fixture`;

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
    request(
      { action: 'users', role: 'admin' },
      { sessionCookie: `__Host-kouspam-session=${trustedAal2Fixture}` },
    ),
    settings,
    (url, init) => {
      assert.equal(init.headers.Authorization, `Bearer ${trustedAal2Fixture}`);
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

test('passes the modern publishable key only as apikey and safely reports email and database failures', async () => {
  for (const [message, reason] of [
    ['Error sending confirmation email', 'email_delivery'],
    [
      '535 5.7.8 Username and Password not accepted (Google BadCredentials)',
      'email_delivery',
    ],
    ['Database error saving new user', 'database'],
  ]) {
    const events = [];
    const result = await handleAccount(
      request({
        action: 'signup',
        email: confirmed.email,
        password: 'fixture-password-strong',
      }),
      settings,
      (url, init) => {
        assert.match(url, /\/auth\/v1\/signup\?/);
        assert.equal(init.headers.apikey, settings.KOUSPAM_SUPABASE_PUBLIC_KEY);
        assert.equal(init.headers.Authorization, undefined);
        return Response.json(
          {
            msg: message,
            error_code: 'unexpected_failure',
            details: 'private detail should never be logged',
          },
          { status: 500 },
        );
      },
      (event) => events.push(event),
    );
    const incident = result.headers.get('x-kouspam-incident');
    assert.match(incident, /^[a-f0-9-]{36}$/);
    assert.equal(result.status, 503);
    assert.deepEqual(await result.json(), { error: 'unavailable' });
    assert.deepEqual(events, [
      {
        event: 'kouspam_account_failure',
        incident,
        operation: '/auth/v1/signup',
        reason,
        upstreamStatus: 500,
      },
    ]);
  }
});

test('a rejected Supabase API key is an outage, while a credential rejection stays generic', async () => {
  for (const [payload, status, expected] of [
    [{ message: 'Invalid API key' }, 401, 503],
    [
      { error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
      400,
      401,
    ],
  ]) {
    const events = [];
    const result = await handleAccount(
      request({
        action: 'login',
        email: confirmed.email,
        password: 'fixture-password-strong',
      }),
      settings,
      () => Response.json(payload, { status }),
      (event) => events.push(event),
    );
    assert.equal(result.status, expected);
    assert.deepEqual(
      events.map((event) => event.reason),
      expected === 503 ? ['api_key_rejected'] : [],
    );
  }
});

test('distinguishes an Auth network timeout from a provider response without logging request data', async () => {
  const events = [];
  const result = await handleAccount(
    request({ action: 'recover', email: confirmed.email }),
    settings,
    () => {
      throw new DOMException('Private provider destination', 'TimeoutError');
    },
    (event) => events.push(event),
  );
  assert.equal(result.status, 503);
  assert.equal(events[0].reason, 'provider_timeout');
  assert.equal(events[0].operation, '/auth/v1/recover');
  assert.doesNotMatch(JSON.stringify(events), /Private provider destination|@/);
});

test('the gateway denies password-only admin requests before the administrative RPC', async () => {
  const result = await handleAccount(
    request({ action: 'users', aal: 'aal2' }, { sessionCookie: cookie }),
    settings,
    (url) => {
      assert.match(url, /auth\/v1\/user$/);
      return Response.json(confirmed);
    },
  );
  assert.equal(result.status, 403);
  assert.deepEqual(await result.json(), { error: 'mfa_required' });
});

test('TOTP challenge consumes an exact six-digit code and upgrades only the HttpOnly cookie', async () => {
  const calls = [];
  const result = await handleAccount(
    request(
      { action: 'mfa-verify', factorId, code: '012345' },
      { sessionCookie: cookie },
    ),
    settings,
    (url, init) => {
      const path = new globalThis.URL(url).pathname;
      calls.push(path);
      if (path.endsWith('/user'))
        return Response.json({
          ...confirmed,
          id: fixtureUid,
          factors: [pending],
        });
      if (path.endsWith('/challenge'))
        return Response.json({ id: challengeId });
      assert.deepEqual(JSON.parse(init.body), {
        challenge_id: challengeId,
        code: '012345',
      });
      return Response.json({
        access_token: trustedAal2Fixture,
        refresh_token: 'private',
        expires_in: 3600,
      });
    },
  );
  assert.deepEqual(calls, [
    '/auth/v1/user',
    `/auth/v1/factors/${factorId}/challenge`,
    `/auth/v1/factors/${factorId}/verify`,
  ]);
  assert.equal(result.status, 200);
  assert.match(
    result.headers.get('set-cookie'),
    /Max-Age=3600; Secure; HttpOnly; SameSite=Strict/,
  );
  assert.deepEqual(await result.json(), { ok: true });
});

test('profiles can resume a first TOTP without exposing its secret or treating it as verified', async () => {
  for (const role of ['passenger', 'admin']) {
    const profile = { role };
    const result = await handleAccount(
      request({ action: 'profile' }, { sessionCookie: cookie }),
      settings,
      (url) =>
        url.endsWith('/user')
          ? Response.json({
              ...confirmed,
              factors: [{ ...pending, secret: 'fixture-only' }],
            })
          : Response.json([profile]),
    );
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), {
      email: confirmed.email,
      profile,
      mfa: {
        aal2: false,
        factors: [],
        adminReady: false,
        pendingFactorId: role === 'passenger' ? factorId : null,
      },
    });
  }
});

test('password-only sessions cannot use a pending TOTP in place of an existing verified factor', async () => {
  const result = await handleAccount(
    request(
      { action: 'mfa-verify', factorId, code: '012345' },
      { sessionCookie: cookie },
    ),
    settings,
    (url) => {
      assert.match(url, /auth\/v1\/user$/);
      return Response.json({
        ...confirmed,
        factors: [pending, { ...pending, id: challengeId, status: 'verified' }],
      });
    },
  );
  assert.equal(result.status, 403);
  assert.deepEqual(await result.json(), { error: 'mfa_failed' });
});

test('enrollment discards provider SVG and returns only private data needed to display a local QR', async () => {
  const secret = 'ABCDEFGHIJKLMNOP';
  const uri = 'otpauth://totp/KousPam:fixture?secret=' + secret;
  const result = await handleAccount(
    request({ action: 'mfa-enroll' }, { sessionCookie: cookie }),
    settings,
    (url) => {
      if (url.endsWith('/user')) return Response.json(confirmed);
      assert.match(url, /auth\/v1\/factors$/);
      return Response.json({
        id: factorId,
        totp: { uri, secret, qr_code: '<unsafe-fixture />' },
      });
    },
  );
  assert.equal(result.status, 200);
  assert.match(result.headers.get('cache-control'), /no-store/);
  assert.deepEqual(await result.json(), { factorId, uri, secret });
});

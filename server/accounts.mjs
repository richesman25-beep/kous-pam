import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { URL } from 'node:url';

const { Response, TextDecoder, TextEncoder, fetch, AbortSignal, console } =
  globalThis;

const SESSION = '__Host-kouspam-session';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const tokenPattern = /^[A-Za-z0-9._-]{16,8192}$/;
const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

function tokenClaims(token) {
  try {
    const parts = token.split('.');
    return parts.length === 3
      ? JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
      : null;
  } catch {
    return null;
  }
}

function sessionCookie(token, age) {
  return `${SESSION}=${token}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`;
}

function response(status, data, cookie, incident) {
  const headers = {
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  };
  if (cookie) headers['Set-Cookie'] = cookie;
  if (status === 405) headers.Allow = 'POST';
  if (incident) headers['X-KousPam-Incident'] = incident;
  return Response.json(data, { status, headers });
}

function configuration(env) {
  try {
    const service = new URL(env.KOUSPAM_SUPABASE_URL);
    const site = new URL(env.KOUSPAM_AUTH_ORIGIN);
    const key = env.KOUSPAM_SUPABASE_PUBLIC_KEY;
    if (
      service.protocol === 'https:' &&
      site.protocol === 'https:' &&
      service.href === service.origin + '/' &&
      site.href === site.origin + '/' &&
      key?.startsWith('sb_publishable_')
    )
      return { service: service.origin, site: site.origin, key };
  } catch {
    // Keep the public site usable when no account service is configured.
  }
  return null;
}

async function providerFailure(result, operation) {
  const body = await result
    .clone()
    .json()
    .catch(() => null);
  const code = result.headers.get('x-sb-error-code') || body?.error_code;
  const message = String(body?.msg || body?.message || '');
  if (
    result.status === 401 &&
    /^(?:invalid api key|no api key found in request|api key is missing)$/i.test(
      message.trim().replace(/\.$/, ''),
    )
  )
    return 'api_key_rejected';
  if (code === 'signup_disabled' || code === 'email_provider_disabled')
    return 'signup_disabled';
  if (result.status < 500) return null;
  if (
    /error (?:sending|sending a) (?:confirmation|recovery|reset|password recovery) (?:email|mail)|error sending email|smtp|535 5\.7\.8|badcredentials/i.test(
      message,
    )
  )
    return 'email_delivery';
  if (operation.startsWith('/rest/') || /^database error/i.test(message))
    return 'database';
  return 'provider_unavailable';
}

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Missing body');
  const decoder = new TextDecoder();
  let size = 0;
  let raw = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 4096) {
      await reader.cancel();
      throw new Error('Body limit');
    }
    raw += decoder.decode(value, { stream: true });
  }
  const value = JSON.parse(raw + decoder.decode());
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid body');
  return value;
}

export async function handleAccount(
  request,
  env,
  call = fetch,
  report = (event) => console.error(JSON.stringify(event)),
) {
  let incident;
  function note(operation, reason, upstreamStatus) {
    incident ??= randomUUID();
    report({
      event: 'kouspam_account_failure',
      incident,
      operation,
      reason,
      upstreamStatus,
    });
  }
  function unavailable(cookie) {
    return response(503, { error: 'unavailable' }, cookie, incident);
  }
  if (request.method !== 'POST') return response(405, { error: 'request' });
  const config = configuration(env);
  if (!config) {
    note('configuration', 'missing_or_invalid_environment');
    return unavailable();
  }
  if (
    request.headers.get('origin') !== config.site ||
    request.headers.get('content-type')?.split(';')[0] !== 'application/json'
  ) {
    return response(403, { error: 'request' });
  }

  let body;
  try {
    body = await readBody(request);
  } catch {
    return response(400, { error: 'request' });
  }

  const token = request.headers
    .get('cookie')
    ?.split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith(`${SESSION}=`))
    ?.slice(SESSION.length + 1);
  const authenticated = tokenPattern.test(token ?? '');
  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const language = body.language === 'ht' ? 'ht' : 'fr';
  const validEmail = email.length <= 254 && emailPattern.test(email);
  const validPassword =
    password.length >= 12 && new TextEncoder().encode(password).length <= 72;
  const emailRedirect = `${config.site}/${language}/compte/`;

  async function upstream(path, { method = 'POST', data, access } = {}) {
    const headers = { apikey: config.key, 'Content-Type': 'application/json' };
    if (access) headers.Authorization = `Bearer ${access}`;
    const operation = path
      .split('?')[0]
      .replace(/(\/factors\/)[a-f0-9-]{36}/i, '$1:factor');
    let result;
    try {
      result = await call(config.service + path, {
        method,
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        body: data === undefined ? undefined : JSON.stringify(data),
      });
    } catch (error) {
      note(
        operation,
        error?.name === 'TimeoutError'
          ? 'provider_timeout'
          : 'provider_connection',
      );
      throw error;
    }
    if (
      result.status >= 500 ||
      (!access &&
        (result.status === 401 ||
          result.status === 422 ||
          result.status === 400))
    ) {
      const reason = await providerFailure(result, operation);
      if (reason) note(operation, reason, result.status);
      if (reason === 'api_key_rejected' || reason === 'signup_disabled')
        throw new Error('Provider configuration rejected');
    }
    return result;
  }
  function rpc(name, data = {}) {
    return upstream('/rest/v1/rpc/' + name, { data, access: token });
  }
  const reset = response.bind(null, 401, { error: 'session' });

  try {
    if (body.action === 'signup' || body.action === 'recover') {
      if (!validEmail || (body.action === 'signup' && !validPassword))
        return response(400, { error: 'input' });
      const signup = body.action === 'signup';
      const result = await upstream(
        `/auth/v1/${signup ? 'signup' : 'recover'}?redirect_to=${encodeURIComponent(emailRedirect)}`,
        {
          data: signup ? { email, password, data: { language } } : { email },
        },
      );
      if (result.status >= 500) return unavailable();
      // Identical response for registered, unregistered and throttled addresses.
      return response(202, { ok: true });
    }

    if (body.action === 'login' || body.action === 'verify') {
      const verify = body.action === 'verify';
      if (
        (!verify &&
          (!validEmail ||
            !password ||
            new TextEncoder().encode(password).length > 72)) ||
        (verify &&
          (!tokenPattern.test(typeof body.code === 'string' ? body.code : '') ||
            !['email', 'recovery'].includes(body.mode) ||
            (body.mode === 'recovery' && !validPassword)))
      ) {
        return response(400, { error: 'input' });
      }
      const result = await upstream(
        verify ? '/auth/v1/verify' : '/auth/v1/token?grant_type=password',
        {
          data: verify
            ? { token_hash: body.code, type: body.mode }
            : { email, password },
        },
      );
      if (result.status >= 500) return unavailable();
      if (!result.ok)
        return response(result.status === 429 ? 429 : 401, {
          error: result.status === 429 ? 'rate' : 'credentials',
        });
      const {
        access_token: access,
        expires_in: expires,
        user,
      } = await result.json();
      if (
        !tokenPattern.test(access ?? '') ||
        !user?.email_confirmed_at ||
        !Number.isFinite(expires) ||
        expires < 1
      ) {
        return unavailable();
      }
      if (verify && body.mode === 'recovery') {
        const updated = await upstream('/auth/v1/user', {
          method: 'PUT',
          data: { password },
          access,
        });
        if (!updated.ok) return response(400, { error: 'input' });
        const revoked = await upstream('/auth/v1/logout?scope=global', {
          access,
        });
        if (!revoked.ok) return unavailable(sessionCookie('', 0));
        return response(200, { ok: true }, sessionCookie('', 0));
      }
      return response(
        200,
        { ok: true },
        sessionCookie(access, Math.min(3600, Math.floor(expires))),
      );
    }

    if (body.action === 'logout') {
      if (authenticated) {
        try {
          const result = await upstream('/auth/v1/logout?scope=local', {
            access: token,
          });
          if (!result.ok && result.status !== 401) {
            return response(
              503,
              { error: 'logout_unconfirmed' },
              sessionCookie('', 0),
            );
          }
        } catch {
          return response(
            503,
            { error: 'logout_unconfirmed' },
            sessionCookie('', 0),
          );
        }
      }
      return response(200, { ok: true }, sessionCookie('', 0));
    }
    if (!authenticated) return reset(sessionCookie('', 0));

    const identity = await upstream('/auth/v1/user', {
      method: 'GET',
      access: token,
    });
    if (identity.status === 401 || identity.status === 403)
      return reset(sessionCookie('', 0));
    if (!identity.ok) return unavailable();
    const user = await identity.json();
    if (!user.email_confirmed_at) return reset(sessionCookie('', 0));

    // Supabase has validated this cookie through /user. The database still
    // authorizes the active session, role and approved TOTP factor separately.
    const aal2 = tokenClaims(token)?.aal === 'aal2';
    const totpFactors = (
      Array.isArray(user.factors) ? user.factors : []
    ).filter(
      (factor) =>
        factor.factor_type === 'totp' && uuidPattern.test(factor.id ?? ''),
    );
    const factors = totpFactors
      .filter((factor) => factor.status === 'verified')
      .map(({ id, friendly_name }) => ({
        id,
        label:
          typeof friendly_name === 'string' ? friendly_name.slice(0, 60) : '',
      }));
    function mfaFailure(result) {
      if (result.status >= 500) return unavailable();
      if (result.status === 401) return reset(sessionCookie('', 0));
      if (result.status === 429) return response(429, { error: 'rate' });
      return response(result.status === 403 ? 403 : 400, {
        error: 'mfa_failed',
      });
    }

    let result;
    switch (body.action) {
      case 'profile':
        result = await rpc('kouspam_profile');
        if (!result.ok) break;
        {
          const profile = (await result.json())[0];
          if (!profile) return reset(sessionCookie('', 0));
          let adminReady = false;
          if (profile.role === 'admin' && aal2) {
            const ready = await rpc('kouspam_admin_ready');
            if (!ready.ok) return mfaFailure(ready);
            adminReady = (await ready.json()) === true;
          }
          const pendingFactor =
            profile.role !== 'admin' && factors.length === 0
              ? totpFactors
                  .filter((factor) => factor.status === 'unverified')
                  .sort((a, b) =>
                    String(b.created_at).localeCompare(String(a.created_at)),
                  )[0]
              : undefined;
          return response(200, {
            email: user.email,
            profile,
            mfa: {
              aal2,
              factors,
              adminReady,
              pendingFactorId: pendingFactor?.id ?? null,
            },
          });
        }
      case 'save': {
        const phone =
          typeof body.phone === 'string'
            ? body.phone.replace(/[ ()-]/g, '')
            : '';
        if (phone && !/^\+509\d{8}$/.test(phone))
          return response(400, { error: 'input' });
        if (
          typeof body.name !== 'string' ||
          !body.name.trim() ||
          [...body.name.trim()].length > 80 ||
          !['fr', 'ht'].includes(body.language)
        )
          return response(400, { error: 'input' });
        result = await rpc('kouspam_update_profile', {
          p_name: body.name.trim(),
          p_language: body.language,
          p_phone: phone || null,
        });
        break;
      }
      case 'driver':
        result = await rpc('kouspam_request_driver');
        break;
      case 'mfa-enroll': {
        if (!aal2 && factors.length > 0)
          return response(403, { error: 'mfa_required' });
        const enrollment = await upstream('/auth/v1/factors', {
          access: token,
          data: {
            factor_type: 'totp',
            issuer: 'KousPam',
            friendly_name: 'KousPam ' + randomUUID().slice(0, 8),
          },
        });
        if (!enrollment.ok) return mfaFailure(enrollment);
        const { id, totp } = await enrollment.json();
        if (
          !uuidPattern.test(id ?? '') ||
          !/^otpauth:\/\/totp\//.test(totp?.uri ?? '') ||
          !/^[A-Z2-7]{16,128}$/.test(totp?.secret ?? '')
        )
          return unavailable();
        return response(200, {
          factorId: id,
          uri: totp.uri,
          secret: totp.secret,
        });
      }
      case 'mfa-verify': {
        if (
          typeof body.factorId !== 'string' ||
          !uuidPattern.test(body.factorId) ||
          typeof body.code !== 'string' ||
          !/^\d{6}$/.test(body.code)
        )
          return response(400, { error: 'input' });
        const factor = totpFactors.find(({ id }) => id === body.factorId);
        if (
          factor?.status !== 'verified' &&
          (factor?.status !== 'unverified' || (!aal2 && factors.length > 0))
        ) {
          return response(403, { error: 'mfa_failed' });
        }
        const base = '/auth/v1/factors/' + body.factorId;
        const challenge = await upstream(base + '/challenge', {
          access: token,
          data: {},
        });
        if (!challenge.ok) return mfaFailure(challenge);
        const { id } = await challenge.json();
        if (!uuidPattern.test(id ?? '')) return unavailable();
        const verified = await upstream(base + '/verify', {
          access: token,
          data: { challenge_id: id, code: body.code },
        });
        if (!verified.ok) return mfaFailure(verified);
        const { access_token: access, expires_in: expires } =
          await verified.json();
        const claims = tokenClaims(access);
        if (
          !tokenPattern.test(access ?? '') ||
          claims?.aal !== 'aal2' ||
          claims.sub !== user.id ||
          !Number.isFinite(expires) ||
          expires < 1
        )
          return unavailable();
        return response(
          200,
          { ok: true },
          sessionCookie(access, Math.min(3600, Math.floor(expires))),
        );
      }
      case 'users': {
        if (!aal2) return response(403, { error: 'mfa_required' });
        const cursor = body.cursor;
        if (
          cursor &&
          (typeof cursor.at !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/.test(
              cursor.at,
            ) ||
            typeof cursor.id !== 'string' ||
            !uuidPattern.test(cursor.id))
        )
          return response(400, { error: 'input' });
        result = await rpc(
          'kouspam_admin_users',
          cursor ? { p_before: cursor.at, p_before_id: cursor.id } : {},
        );
        if (result.ok) return response(200, { users: await result.json() });
        break;
      }
      default:
        return response(400, { error: 'request' });
    }
    if (result.status === 401) return reset(sessionCookie('', 0));
    if (result.status === 403) return response(403, { error: 'forbidden' });
    if (!result.ok) return unavailable();
    return response(200, { ok: true });
  } catch {
    if (!incident) note('gateway', 'unexpected_response');
    return unavailable();
  }
}

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const alice = 'ae0c253f-4ad6-4d72-b75b-3a068ccf19ff';
const bob = '3384e78e-4eba-417f-81a3-b82494d1b2fe';
const aliceSession = '57daf08e-431e-4339-9bd2-1ba89f508421';
const bobSession = '6d4e2617-ba24-49ff-93d9-b3959477dada';
const bobFactor = 'a0fb27a2-e969-4ba7-88af-193203f5107c';
const unapprovedFactor = '97bcdafa-3186-42a1-ae50-fbd7db3511d6';

test('enforces profile ownership, private roles and session revocation in PostgreSQL', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      alter default privileges in schema public grant all on tables to service_role;
      alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
      create schema auth;
      create table auth.users (
        id uuid primary key, raw_user_meta_data jsonb,
        email_confirmed_at timestamptz, banned_until timestamptz, deleted_at timestamptz
      );
      create table auth.sessions (id uuid primary key, user_id uuid not null references auth.users(id), not_after timestamptz,
        aal text not null default 'aal1', factor_id uuid);
      create table auth.mfa_factors (id uuid primary key, user_id uuid not null references auth.users(id), status text not null, factor_type text not null);
      create function auth.jwt() returns jsonb language sql stable
        as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
      create function auth.uid() returns uuid language sql stable
        as $$ select (auth.jwt()->>'sub')::uuid $$;
      insert into auth.users values ('${alice}', '{}', now(), null, null);
    `);
    await db.exec(
      await readFile('supabase/migrations/202612110001_accounts.sql', 'utf8'),
    );
    const report = await db.query(
      await readFile('supabase/verify_accounts.sql', 'utf8'),
    );
    assert.equal(report.rows.length, 6);
    assert.ok(
      report.rows.every((row) => row.ok),
      JSON.stringify(report.rows),
    );
    await db.exec(`
      insert into auth.users values ('${bob}', '{"language":"ht","role":"admin"}', now(), null, null);
      insert into auth.sessions (id,user_id,not_after) values ('${aliceSession}', '${alice}', null), ('${bobSession}', '${bob}', null);
      update public.kouspam_profiles set role='admin' where user_id='${alice}';
      set role anon;
    `);
    await assert.rejects(
      db.query('select * from public.kouspam_profile()'),
      /permission denied/,
    );
    await db.exec('reset role; set role service_role;');
    await assert.rejects(
      db.query('select * from public.kouspam_profiles'),
      /permission denied/,
    );
    await assert.rejects(
      db.query('select * from public.kouspam_profile()'),
      /permission denied/,
    );
    await db.exec('reset role; set role authenticated;');
    const authenticate = (sub, session_id, aal = 'aal1') =>
      db.query("select set_config('request.jwt.claims', $1, false)", [
        JSON.stringify({ sub, session_id, aal, role: 'authenticated' }),
      ]);
    for (const session of [
      undefined,
      null,
      'invalid',
      { id: bobSession },
      aliceSession,
    ]) {
      await authenticate(bob, session);
      assert.deepEqual(
        (await db.query('select * from public.kouspam_profile()')).rows,
        [],
      );
      await assert.rejects(db.query('select public.kouspam_request_driver()'), {
        code: 'PT401',
      });
      await assert.rejects(
        db.query("select public.kouspam_update_profile('Bob', 'fr', null)"),
        { code: 'PT401' },
      );
    }
    await authenticate(bob, bobSession);
    for (const [column, invalid, valid] of [
      ['email_confirmed_at', 'null', 'now()'],
      ['banned_until', "now() + interval '1 hour'", 'null'],
      ['deleted_at', 'now()', 'null'],
    ]) {
      await db.exec(
        `reset role; update auth.users set ${column}=${invalid} where id='${bob}'; set role authenticated;`,
      );
      assert.deepEqual(
        (await db.query('select * from public.kouspam_profile()')).rows,
        [],
      );
      await db.exec(
        `reset role; update auth.users set ${column}=${valid} where id='${bob}'; set role authenticated;`,
      );
    }
    await db.exec(
      `reset role; update auth.sessions set not_after=now() where id='${bobSession}'; set role authenticated;`,
    );
    assert.deepEqual(
      (await db.query('select * from public.kouspam_profile()')).rows,
      [],
    );
    await db.exec(
      `reset role; update auth.sessions set not_after=null where id='${bobSession}'; set role authenticated;`,
    );
    const bobBefore = (await db.query('select * from public.kouspam_profile()'))
      .rows[0];
    assert.equal(bobBefore.role, 'passenger');
    assert.equal(bobBefore.language, 'ht');
    await assert.rejects(
      db.query("update public.kouspam_profiles set role='admin'"),
      /permission denied/,
    );
    await assert.rejects(
      db.query('select * from public.kouspam_admin_users()'),
      /Access denied/,
    );
    await assert.rejects(
      db.query('select kouspam_private.kouspam_session_user()'),
      /permission denied/,
    );
    await db.query(
      "select public.kouspam_update_profile('Bob', 'fr', '+50900000000')",
    );
    await db.query('select public.kouspam_request_driver()');
    const bobAfter = (await db.query('select * from public.kouspam_profile()'))
      .rows[0];
    assert.equal(bobAfter.display_name, 'Bob');
    assert.equal(bobAfter.phone, '+50900000000');
    await assert.rejects(
      db.query(
        "select public.kouspam_update_profile('Bob', 'fr', '+33000000000')",
      ),
      /Invalid profile/,
    );
    assert.equal(bobAfter.driver_requested, true);
    assert.equal(bobAfter.role, 'passenger');
    await authenticate(alice, aliceSession);
    const aliceRow = (await db.query('select * from public.kouspam_profile()'))
      .rows[0];
    assert.equal(aliceRow.display_name, '');
    assert.equal(aliceRow.phone, null);
    assert.equal(
      'phone' in
        (await db.query('select * from public.kouspam_admin_users()')).rows[0],
      false,
    );
    const users = (await db.query('select * from public.kouspam_admin_users()'))
      .rows;
    assert.equal(users.length, 2);
    const tail = (
      await db.query('select * from public.kouspam_admin_users($1,$2)', [
        users[0].created_at,
        users[0].user_id,
      ])
    ).rows;
    assert.equal(tail.length, 1);
    await db.exec(
      `reset role; delete from auth.sessions where id='${aliceSession}'; set role authenticated;`,
    );
    assert.deepEqual(
      (await db.query('select * from public.kouspam_profile()')).rows,
      [],
    );
    await assert.rejects(
      db.query('select * from public.kouspam_admin_users()'),
      { code: 'PT401' },
    );
    // Trusted fixture promotion does not expose the administration to a driver.
    await db.exec(
      `reset role; update public.kouspam_profiles set role='driver' where user_id='${bob}'; set role authenticated;`,
    );
    await authenticate(bob, bobSession);
    assert.equal(
      (await db.query('select * from public.kouspam_profile()')).rows[0].role,
      'driver',
    );
    await assert.rejects(
      db.query('select * from public.kouspam_admin_users()'),
      { code: '42501' },
    );
    await db.query(
      "select public.kouspam_update_profile('Bob chauffeur', 'ht', null)",
    );
    assert.equal(
      (await db.query('select * from public.kouspam_profile()')).rows[0]
        .display_name,
      'Bob chauffeur',
    );

    await db.exec('reset role;');
    await db.exec(
      await readFile('supabase/migrations/202612130001_admin_mfa.sql', 'utf8'),
    );
    const mfaChecks = await db.query(
      await readFile('supabase/verify_admin_mfa.sql', 'utf8'),
    );
    assert.ok(Object.values(mfaChecks.rows[0]).every(Boolean));
    const bootstrap = await readFile(
      'supabase/bootstrap_first_admin.sql',
      'utf8',
    );
    const firstAdmin = (id) =>
      bootstrap
        .replace(
          "target uuid := '00000000-0000-0000-0000-000000000000'",
          `target uuid := '${id}'`,
        )
        .replace(
          "primary_factor uuid := '00000000-0000-0000-0000-000000000000'",
          `primary_factor uuid := '${bobFactor}'`,
        );
    await db.exec('reset role;');
    await assert.rejects(
      db.exec(bootstrap),
      /Set the verified account and approved/,
    );
    await db.exec('rollback;');
    await assert.rejects(
      db.exec(firstAdmin(bob)),
      /An administrator already exists/,
    );
    await db.exec('rollback;');
    await db.exec(
      `update public.kouspam_profiles set role='passenger' where user_id in ('${alice}','${bob}');`,
    );
    await assert.rejects(db.exec(firstAdmin(bob)), /Every approved factor/);
    await db.exec('rollback;');
    await db.exec(`insert into auth.mfa_factors values
      ('${bobFactor}','${bob}','verified','totp'),
      ('${unapprovedFactor}','${bob}','verified','totp');`);
    await db.exec(firstAdmin(bob));
    assert.equal(
      (
        await db.query(
          'select count(*)::integer as n from auth.sessions where user_id=$1',
          [bob],
        )
      ).rows[0].n,
      0,
    );
    const created = (
      await db.query(
        "select user_id from public.kouspam_profiles where role='admin'",
      )
    ).rows;
    assert.deepEqual(created, [{ user_id: bob }]);
    await db.exec(
      `insert into auth.sessions (id,user_id,aal,factor_id) values ('${bobSession}','${bob}','aal2','${unapprovedFactor}'); set role authenticated;`,
    );
    await authenticate(bob, bobSession, 'aal2');
    await assert.rejects(
      db.query('select * from public.kouspam_admin_users()'),
      { code: '42501' },
    );
    await db.exec(
      `reset role; update auth.sessions set factor_id='${bobFactor}' where id='${bobSession}'; set role authenticated;`,
    );
    await authenticate(bob, bobSession, 'aal1');
    await assert.rejects(
      db.query('select * from public.kouspam_admin_users()'),
      { code: '42501' },
    );
    await authenticate(bob, bobSession, 'aal2');
    assert.equal(
      (await db.query('select public.kouspam_admin_ready() as ready')).rows[0]
        .ready,
      true,
    );
    assert.equal(
      (await db.query('select * from public.kouspam_admin_users()')).rows
        .length,
      2,
    );
    await db.exec(
      `reset role; delete from auth.mfa_factors where id='${bobFactor}'; set role authenticated;`,
    );
    await assert.rejects(
      db.query('select * from public.kouspam_admin_users()'),
      { code: '42501' },
    );
  } finally {
    await db.close();
  }
});

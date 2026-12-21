import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('the Geoapify quota is persistent, weighted, global and accessible only through the dedicated RPC', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'kouspam-quota-'));
  let db = new PGlite(directory);
  const token = 'a'.repeat(64);
  const reserve = (operation = 'route_pair', gate = token) =>
    db.query('select * from public.kouspam_reserve_geoapify($1, $2)', [
      gate,
      operation,
    ]);
  const table = 'kouspam_private.geoapify_credit_reservations';
  const settings = 'kouspam_private.geoapify_quota_config';
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
      create schema kouspam_private;
      revoke all on schema kouspam_private from public, anon, authenticated, service_role;
    `);
    await db.exec(
      await readFile(
        'supabase/migrations/202612200001_geoapify_quota.sql',
        'utf8',
      ),
    );
    await db.exec('set role anon');
    await assert.rejects(reserve(), { code: '42501' });
    await db.exec('reset role');
    await db.query(
      `insert into ${settings}(gate_digest, daily_credit_limit) select sha256(convert_to($1, 'UTF8')), 7`,
      [token],
    );
    await assert.rejects(
      db.query(`update ${settings} set daily_credit_limit=2401`),
      { code: '23514' },
    );

    for (const role of ['anon', 'authenticated', 'service_role']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query(`select * from ${table}`), {
        code: '42501',
      });
      await assert.rejects(db.query(`select * from ${settings}`), {
        code: '42501',
      });
      if (role !== 'anon') await assert.rejects(reserve(), { code: '42501' });
      await db.exec('reset role');
    }
    await db.exec('set role anon');
    await assert.rejects(reserve('route_pair', 'b'.repeat(64)), {
      code: '42501',
    });
    await assert.rejects(reserve('unsupported'), { code: '42501' });
    const results = await Promise.all([
      reserve(),
      reserve(),
      reserve('geocode_reverse'),
      reserve(),
      reserve('geocode_search'),
    ]);
    assert.deepEqual(
      results.map(({ rows }) => rows[0].allowed),
      [true, true, true, true, false],
    );
    assert.ok(results.at(-1).rows[0].retry_after > 86390);
    await db.close();
    db = new PGlite(directory);
    await db.exec('set role anon');
    assert.equal((await reserve('geocode_search')).rows[0].allowed, false);

    await db.exec(
      `reset role; update ${table} set reserved_at = now() - interval '25 hours'; update ${settings} set daily_credit_limit=2400; set role anon`,
    );
    const burst = await Promise.all(Array.from({ length: 7 }, () => reserve()));
    assert.deepEqual(
      burst.map(({ rows }) => rows[0].allowed),
      [true, true, true, true, false, false, false],
    );
    assert.equal(burst.at(-1).rows[0].retry_after, 1);
    await db.exec(`reset role; update ${table} set reserved_at = now() - interval '2 seconds';
      insert into ${table}(reserved_at, operation) select now() - interval '30 seconds', 'geocode_search' from generate_series(1, 56);
      set role anon`);
    const minute = (await reserve()).rows[0];
    assert.equal(minute.allowed, false);
    assert.ok(minute.retry_after >= 25 && minute.retry_after <= 30);
    await db.exec('reset role');
    assert.deepEqual(
      (await db.query(`select sum(credits)::int as total from ${table}`)).rows,
      [{ total: 64 }],
    );

    await db.exec(`delete from ${table};
      insert into ${table}(reserved_at, operation)
      select now() - interval '23 hours', 'route_pair' from generate_series(1, 1199);
      set role anon`);
    assert.equal((await reserve()).rows[0].allowed, true);
    const daily = (await reserve('geocode_search')).rows[0];
    assert.equal(daily.allowed, false);
    assert.ok(daily.retry_after >= 3590 && daily.retry_after <= 3600);
    await db.exec('reset role');
    assert.deepEqual(
      (await db.query(`select sum(credits)::int as total from ${table}`)).rows,
      [{ total: 2400 }],
    );
  } finally {
    await db.close();
    await rm(directory, { recursive: true, force: true });
  }
});

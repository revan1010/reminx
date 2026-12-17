import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readdir, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { migrate, MIGRATIONS_DIR } from '../src/storage/migrate.ts';
import { createTestDb } from './helpers/pglite-db.ts';

test('migrations apply on an empty database and seed providers and corridors', async () => {
  const db = await createTestDb({ migrate: false });
  try {
    const first = await migrate(db);
    assert.deepEqual(first.applied, ['0001_core.sql', '0002_remittance.sql', '0003_fx.sql', '0004_network_fees.sql', '0005_routes.sql']);

    const providers = await db.query<{ slug: string }>("SELECT slug FROM providers WHERE source_type = 'website_endpoint' ORDER BY slug");
    assert.deepEqual(providers.rows.map((r) => r.slug), ['western_union', 'wise']);
    const total = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM providers');
    assert.equal(total.rows[0]?.n, 16); // 2 remittance + 10 FX sources (0003) + 4 chain-fee sources (0004)
    const corridors = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM corridors');
    assert.equal(corridors.rows[0]?.n, 10);

    const second = await migrate(db);
    assert.deepEqual(second.applied, []);
    assert.equal(second.skipped.length, 5);
  } finally {
    await db.close();
  }
});

test('0005 seeds the M4b route data and allows ETH bids', async () => {
  const db = await createTestDb();
  try {
    const n = async (sql: string) => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM (${sql}) x`)).rows[0]?.n;
    assert.equal(await n('SELECT 1 FROM onramp_fees'), 4);
    assert.equal(await n('SELECT 1 FROM send_fees'), 8);
    assert.equal(await n('SELECT 1 FROM offramp_fees'), 10);
    assert.equal(await n('SELECT 1 FROM ramp_chains'), 34);
    // Every off-ramp with chains has a fee row, and every chain row has a send-fee rule that is not 'not_supported'.
    assert.equal(await n(`SELECT 1 FROM ramp_chains c WHERE NOT EXISTS (
      SELECT 1 FROM offramp_fees f WHERE f.provider_id = c.provider_id AND (f.asset IS NULL OR f.asset = c.asset))`), 0);
    assert.equal(await n(`SELECT 1 FROM ramp_chains c WHERE NOT EXISTS (
      SELECT 1 FROM send_fees s WHERE s.asset = c.asset AND s.chain = c.chain AND s.rule <> 'not_supported')`), 0);
    // Exact values survive (decimal strings).
    const dcx = (await db.query<Record<string, string>>(
      `SELECT f.trade_pct::text, f.extra_pct::text, f.min_withdrawal::text, f.checked_on
         FROM offramp_fees f JOIN providers p ON p.id = f.provider_id WHERE p.slug = 'coindcx'`)).rows[0];
    assert.deepEqual(dcx, { trade_pct: '0.500000', extra_pct: '1.090000', min_withdrawal: '100.0000', checked_on: '2026-03-03' });
    const mxn = (await db.query<{ checked_on: string | null }>(
      "SELECT checked_on FROM offramp_fees WHERE currency = 'MXN'")).rows[0];
    assert.equal(mxn?.checked_on, null);
    // A bad date format and a flat rule without its amount are refused.
    await assert.rejects(db.query("INSERT INTO onramp_fees (venue, asset, funding_method, fee_pct, spread_pct, unit_price_usd, checked_on, source) VALUES ('x','USDC','ach',0,0,1,'June 2026','t')"));
    await assert.rejects(db.query("INSERT INTO send_fees (venue, asset, chain, rule, source) VALUES ('x','USDT','polygon','flat_usd','t')"));
    // exchange_bids accepts ETH, and still refuses other assets.
    const check = (await db.query<{ def: string }>(
      "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'exchange_bids_asset_check'")).rows[0]?.def ?? '';
    assert.match(check, /'ETH'/);
    assert.doesNotMatch(check, /'BTC'/);
  } finally {
    await db.close();
  }
});

test('an applied migration that was edited later is refused', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'reminx-mig-'));
  for (const f of await readdir(MIGRATIONS_DIR)) await copyFile(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  const db = await createTestDb({ migrate: false });
  try {
    await migrate(db, dir);
    await writeFile(path.join(dir, '0002_remittance.sql'), '-- edited\nSELECT 1;');
    await assert.rejects(migrate(db, dir), /was changed after it was applied/);
  } finally {
    await db.close();
  }
});

test('NUMERIC values keep exact decimal precision', async () => {
  const db = await createTestDb();
  try {
    const res = await db.query<{ v: string }>(
      "SELECT ('0.1'::numeric(20,8) + '0.2'::numeric(20,8))::text AS v",
    );
    assert.equal(res.rows[0]?.v, '0.30000000');
  } finally {
    await db.close();
  }
});

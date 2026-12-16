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
    assert.deepEqual(first.applied, ['0001_core.sql', '0002_remittance.sql', '0003_fx.sql', '0004_network_fees.sql']);

    const providers = await db.query<{ slug: string }>("SELECT slug FROM providers WHERE source_type = 'website_endpoint' ORDER BY slug");
    assert.deepEqual(providers.rows.map((r) => r.slug), ['western_union', 'wise']);
    const total = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM providers');
    assert.equal(total.rows[0]?.n, 16); // 2 remittance + 10 FX sources (0003) + 4 chain-fee sources (0004)
    const corridors = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM corridors');
    assert.equal(corridors.rows[0]?.n, 10);

    const second = await migrate(db);
    assert.deepEqual(second.applied, []);
    assert.equal(second.skipped.length, 4);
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

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = (args: string[], env: Record<string, string> = {}) =>
  spawnSync(process.execPath, ['src/cli.ts', ...args], {
    cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH ?? '', ...env }, timeout: 20_000,
  });

test('usage errors exit 64 and make no connection', () => {
  assert.equal(cli([]).status, 64);
  assert.equal(cli(['collect']).status, 64);
  assert.equal(cli(['collect', '--job', 'remittance:wise']).status, 64); // neither --live nor --fixture
  assert.equal(cli(['collect', '--job', 'remittance:wise', '--live', '--fixture']).status, 64);
  assert.equal(cli(['collect', '--job', 'nope', '--fixture']).status, 64);
  assert.equal(cli(['collect', '--job', 'remittance:wise', '--fixture', '--amount', '123'], { DATABASE_URL: 'postgresql://x@127.0.0.1:1/x' }).status, 64);
  assert.equal(cli(['collect', '--job', 'remittance:wise', '--fixture', '--bogus']).status, 64);
});

test('a missing DATABASE_URL is a usage error', () => {
  const r = cli(['collect', '--job', 'remittance:wise', '--fixture']);
  assert.equal(r.status, 64);
  assert.match(r.stderr, /DATABASE_URL is not set/);
});

test('an unreachable database fails with exit 1 and hides the password', () => {
  const r = cli(['migrate'], { DATABASE_URL: 'postgresql://u:secret@127.0.0.1:1/x' });
  assert.equal(r.status, 1);
  assert.ok(!`${r.stdout}${r.stderr}`.includes('secret'));
  assert.match(r.stdout, /u:\*\*\*@127\.0\.0\.1/);
});

test('fx takes no --corridor or --amount', () => {
  assert.equal(cli(['collect', '--job', 'fx', '--fixture', '--corridor', 'US-IN']).status, 64);
  assert.equal(cli(['collect', '--job', 'fx', '--fixture', '--amount', '100']).status, 64);
});

test('network-fees takes no --corridor or --amount', () => {
  assert.equal(cli(['collect', '--job', 'network-fees', '--fixture', '--corridor', 'US-IN']).status, 64);
});

test('exit codes: partial is 2, or 0 with --partial-ok; failed stays 1', async () => {
  const { exitCodeFor } = await import('../src/cli.ts');
  assert.equal(exitCodeFor('success'), 0);
  assert.equal(exitCodeFor('partial'), 2);
  assert.equal(exitCodeFor('partial', true), 0);
  assert.equal(exitCodeFor('failed', true), 1);
  assert.equal(exitCodeFor('skipped_locked', true), 3);
});

test('--partial-ok is a known option', () => {
  const r = cli(['collect', '--job', 'fx', '--fixture', '--partial-ok']);
  assert.equal(r.status, 64);
  assert.match(r.stderr, /DATABASE_URL is not set/); // not an unknown-option error
});

test('an unknown name in FX_SKIP_EXCHANGES is a usage error before any connection', () => {
  const r = cli(['collect', '--job', 'fx', '--fixture'], { FX_SKIP_EXCHANGES: 'quidax,nope', DATABASE_URL: 'postgresql://x@127.0.0.1:1/x' });
  assert.equal(r.status, 64);
  assert.match(r.stderr, /unknown exchange\(s\): nope/);
  assert.ok(!r.stdout.includes('database:'));
});

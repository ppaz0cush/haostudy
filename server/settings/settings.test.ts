import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import type { Settings, StorageUse } from '@/contract';
import { MAX_TOTAL_BYTES } from '../limits';
import { createClient, createKey, signedInClient, type Client } from '../testing/client';
import { resetDatabase } from '../testing/database';

let client: Client;

beforeEach(async () => {
  await resetDatabase();
  client = await signedInClient();
});

const change = (settings: Settings) =>
  client.ask<{ settings: Settings }>('POST', '/settings', { settings });

it('keeps what two computers have changed, and answers with everything', async () => {
  expect(await client.ask('GET', '/settings')).toEqual({ settings: {} });
  await change({ 'preferences.theme': 'light', 'preferences.boardGrid': false });
  const all = {
    'last-backup.changedSince': null,
    'preferences.boardGrid': false,
    'preferences.theme': 'dark',
  };
  const { settings } = await change({
    'preferences.theme': 'dark',
    'last-backup.changedSince': null,
  });
  expect(settings).toEqual(all);
  expect(await client.ask('GET', '/settings')).toEqual({ settings: all });
});

it('refuses what is no setting, and changes nothing then', async () => {
  for (const settings of [{ '': 1 }, { __proto__x: 1 }, { theme: 'x'.repeat(20_000) }]) {
    const { error } = await client.ask('POST', '/settings', { settings: { good: 1, ...settings } });
    expect(error?.code).toBe('bad_request');
  }
  expect(await client.ask('GET', '/settings')).toEqual({ settings: {} });
});

it('says how much space is used, also to programs with a key', async () => {
  const key = await createKey(client, 'Tool');
  const readUse = () => createClient({ key }).ask<StorageUse>('GET', '/storage');
  const before = await readUse();
  expect(before.database.used).toBeGreaterThan(10_000);
  expect(before.database.limit).toBeNull();
  expect(before.files).toMatchObject({ used: 0, count: 0, limit: MAX_TOTAL_BYTES });

  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO files (sha256, size, stored_at) VALUES ('a', 700, ''), ('b', 5, '')",
    ),
    env.DB.prepare(
      "INSERT INTO settings (name, value, updated_at) VALUES ('large', json_quote(hex(zeroblob(200000))), '')",
    ),
  ]);
  const after = await readUse();
  expect(after.files).toMatchObject({ used: 705, count: 2 });
  expect(after.database.used - before.database.used).toBeGreaterThan(300_000);
});

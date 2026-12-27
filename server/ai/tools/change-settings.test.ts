import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { readSettings } from '../../settings/settings';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';

const COLUMNS = { 'columns.concepts': ['title', 'status'] };
let program: Program;
let ai: Writer;

beforeEach(async () => {
  program = await startProgram();
  await program.ask('POST', '/settings', {
    settings: { ...COLUMNS, 'preferences.density': 'comfortable' },
  });
  ai = await startWriter();
});

describe('change_settings', () => {
  it('changes what was sent, says what was there before, and leaves everything else', async () => {
    const { changed } = await ai.use<{ changed: object[] }>('change_settings', {
      theme: 'light',
      density: 'compact',
      boardGrid: false,
    });
    expect(changed).toEqual([
      { name: 'theme', value: 'light', before: 'dark' },
      { name: 'density', value: 'compact', before: 'comfortable' },
      { name: 'boardGrid', value: false, before: true },
    ]);
    expect(await readSettings(env.DB)).toEqual({
      ...COLUMNS,
      'preferences.theme': 'light',
      'preferences.density': 'compact',
      'preferences.boardGrid': false,
    });
  });

  it('refuses what cannot be chosen, and then changes nothing at all', async () => {
    for (const wrong of [{ theme: 'pink' }, { explorationDepth: 9 }, { password: 'secret' }, {}]) {
      const input = Object.keys(wrong).length > 0 ? { boardSnap: true, ...wrong } : wrong;
      const { error } = await ai.use('change_settings', input);
      expect(error, JSON.stringify(wrong)).toBeTruthy();
    }
    const reader = await startWriter('read');
    expect((await reader.use('change_settings', { theme: 'light' })).error).toBeTruthy();
    expect(await readSettings(env.DB)).toEqual({
      ...COLUMNS,
      'preferences.density': 'comfortable',
    });
  });
});

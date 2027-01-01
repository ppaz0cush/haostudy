import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '@/contract';
import { openApp as openData, resetBrowser } from './testing-tabs';

beforeEach(resetBrowser);

/** A tab that exchanges its settings, as the app does after its start. */
async function openApp(options?: Parameters<typeof openData>[0]) {
  const app = await openData(options);
  const { usePreferences, setPreferences } = await import('@/shared/preferences');
  app.startSettings();
  return { ...app, usePreferences, setPreferences };
}
type App = Awaited<ReturnType<typeof openApp>>;

const stored = ({ gateway }: App) => gateway.loadSettings();
const isStored = (app: App, settings: Settings) =>
  vi.waitFor(async () => expect(await stored(app)).toMatchObject(settings));
const isShown = ({ usePreferences }: App, preferences: object) =>
  vi.waitFor(() => expect(usePreferences.getState()).toMatchObject(preferences));
const keepInBrowser = (preferences: object) =>
  localStorage.setItem('haostudy:preferences', JSON.stringify({ state: preferences, version: 1 }));

describe('settings', () => {
  it('are the same on all computers, and changing one leaves the others alone', async () => {
    const first = await openApp();
    first.setPreferences({ theme: 'light' });
    await isStored(first, { 'preferences.theme': 'light' });
    await first.gateway.saveSettings({ 'preferences.boardGrid': false });
    first.setPreferences({ density: 'comfortable' });
    const all = { theme: 'light', boardGrid: false, density: 'comfortable' };
    await isShown(first, all);

    localStorage.clear();
    await isShown(await openApp({ on: 2 }), all);
  });

  it('that were chosen without a connection are sent later, and count as the last choice', async () => {
    const offline = await openApp();
    offline.control.isOffline = true;
    offline.setPreferences({ theme: 'light' });
    await offline.gateway.saveSettings({
      'preferences.theme': 'system',
      'preferences.boardSnap': true,
    });
    offline.close();

    const later = await openApp();
    await isStored(later, { 'preferences.theme': 'light' });
    await isShown(later, { theme: 'light', boardSnap: true });
    await vi.waitFor(() => expect(localStorage.getItem('haostudy:settings-to-send')).toBeNull());
  });

  it('are not set back by an answer from before the last choice', async () => {
    const app = await openApp();
    app.setPreferences({ theme: 'light' });
    await isStored(app, { 'preferences.theme': 'light' });
    const save = app.disturbed.saveSettings;
    const shown: string[] = [];
    vi.spyOn(app.disturbed, 'saveSettings').mockImplementationOnce(async (settings) => {
      const answer = await save(settings);
      app.setPreferences({ theme: 'dark' });
      app.usePreferences.subscribe(({ theme }) => shown.push(theme));
      return answer;
    });
    app.setPreferences({ theme: 'system' });
    await isStored(app, { 'preferences.theme': 'dark' });
    expect(app.usePreferences.getState().theme).toBe('dark');
    expect(shown).toEqual([]);
  });

  it('are as in the beginning again when the only choice was taken back', async () => {
    const app = await openApp();
    const { theme } = app.usePreferences.getState();
    app.setPreferences({ theme: 'light' });
    await isStored(app, { 'preferences.theme': 'light' });
    await app.gateway.saveSettings({ 'preferences.theme': null });
    app.setPreferences({ density: 'comfortable' });
    await isShown(app, { theme, density: 'comfortable' });
    expect(await stored(app)).toMatchObject({ 'preferences.theme': null });
  });

  it('from before the server are taken over, unless another computer was first', async () => {
    keepInBrowser({ theme: 'light', density: 'comfortable', boardGrid: true });
    const app = await openData();
    await app.gateway.saveSettings({ 'preferences.theme': 'system' });
    app.startSettings();
    await vi.waitFor(async () =>
      expect(await app.gateway.loadSettings()).toEqual({
        'preferences.theme': 'system',
        'preferences.density': 'comfortable',
      }),
    );
  });

  it('of another version are left as they are', async () => {
    const app = await openApp();
    const unknown = { 'preferences.theme': 'pink', 'preferences.sound': true };
    await app.gateway.saveSettings({ ...unknown, 'preferences.boardSnap': true });
    app.setPreferences({ boardGrid: false });
    await isShown(app, { theme: 'dark', boardSnap: true });
    expect(await stored(app)).toMatchObject(unknown);
  });
});

describe('a backup', () => {
  it('contains the settings, and brings them back with everything else', async () => {
    const app = await openApp();
    app.setPreferences({ theme: 'light' });
    await isStored(app, { 'preferences.theme': 'light' });
    app.control.isOffline = false;
    const { file, problem } = await app.createBackup();
    expect(problem).toBeNull();
    app.setPreferences({ theme: 'system', boardGrid: false });
    app.useLastBackup.setState({ changedSince: '2026-01-01T00:00:00.000Z' });
    await isStored(app, {
      'preferences.theme': 'system',
      'backup-of-tech.changedSince': expect.any(String),
    });

    const { settings, source, ...snapshot } = await app.readBackup(file);
    await app.replaceWorkspace(snapshot, { source, settings });
    const later = await openApp();
    await isShown(later, { theme: 'light', boardGrid: false });
    const restored = { at: source.replace('backup:', ''), changedSince: null };
    expect(later.useLastBackup.getState()).toEqual(restored);
    await isStored(later, { 'preferences.theme': 'light', 'backup-of-tech.at': restored.at });
  });

  it('can be restored without settings, and with damaged ones', async () => {
    const app = await openApp();
    const { file } = await app.createBackup();
    const { openZip } = await import('./zip');
    const data = JSON.parse(
      await (await (await openZip(file)).get('data.json')!()).text(),
    ) as object;
    const readWith = async (settings: unknown) =>
      (await app.readBackup(new Blob([JSON.stringify({ ...data, settings })]))).settings;
    const own = { 'backup-of-tech.at': expect.any(String), 'backup-of-tech.changedSince': null };
    expect(await readWith(undefined)).toEqual(own);
    expect(await readWith('broken')).toEqual(own);
    expect(await readWith({ '': 1, 'preferences.theme': 'light' })).toEqual({
      ...own,
      'preferences.theme': 'light',
    });
  });
});

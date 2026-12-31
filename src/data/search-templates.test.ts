import { beforeEach, describe, expect, it, vi } from 'vitest';
import { searchDefaultSetting, searchTemplateSetting, type Settings } from '@/contract';
import { EMPTY_SEARCH_FILTER } from '@/domain';
import { openApp as openData, resetBrowser } from './testing-tabs';

beforeEach(resetBrowser);

/** A tab that exchanges its settings, as the app does after its start. */
async function openApp(options?: Parameters<typeof openData>[0]) {
  const app = await openData(options);
  const store = await import('./search-templates');
  const { exchangeNow } = await import('./settings');
  app.startSettings();
  return { ...app, ...store, exchangeNow };
}
type App = Awaited<ReturnType<typeof openApp>>;

const filters = { ...EMPTY_SEARCH_FILTER, topicIds: ['top_kafka'] };
const add = (app: App, id: string, name = id) => app.saveSearchTemplate({ id, name, filters });
const known = ({ SEARCH_SETTINGS }: App) => SEARCH_SETTINGS.getState();
const isKnown = (app: App, settings: Settings) =>
  vi.waitFor(() => expect(known(app)).toMatchObject(settings));
const isStored = (app: App, settings: Settings) =>
  vi.waitFor(async () => expect(await app.gateway.loadSettings()).toMatchObject(settings));
const setting = searchTemplateSetting;

describe('search templates', () => {
  it('that two computers have added at the same time are both there', async () => {
    const first = await openApp();
    add(first, 'sea_1', 'Ôn tập 🚀');
    const both = {
      [setting('sea_1')]: { name: 'Ôn tập 🚀', workspace: 'main', filters },
      [setting('sea_2')]: { name: 'Kafka' },
    };
    await isStored(first, { [setting('sea_1')]: {} });
    first.close();

    const second = await openApp({ on: 2, isOffline: true, startsLater: true });
    add(second, 'sea_2', 'Kafka');
    second.control.isOffline = false;
    await second.startWorkspace(second.disturbed);
    await second.exchangeNow();
    await isStored(second, both);
    await isKnown(second, both);
    await isKnown(await openApp(), both);
  });

  it('are deleted on every computer, and undoing brings one back as it was', async () => {
    const app = await openApp();
    add(app, 'sea_1');
    app.beginSearchWith('sea_1');
    await isStored(app, { [setting('sea_1')]: {}, [searchDefaultSetting('main')]: 'sea_1' });
    const undo = app.deleteSearchTemplate('sea_1');
    expect(app.readSearchDefault()).toBeNull();
    await isStored(app, { [setting('sea_1')]: null });

    undo();
    expect(app.readSearchDefault()).toMatchObject({ id: 'sea_1', name: 'sea_1', filters });
    await isStored(app, { [setting('sea_1')]: { name: 'sea_1', filters } });

    // Another computer, or an AI.
    await app.gateway.saveSettings({ [setting('sea_1')]: null });
    void app.exchangeNow();
    await vi.waitFor(() => expect(app.readSearchDefault()).toBeNull());
  });

  it('that are too large are refused, because they would stop all settings', async () => {
    const app = await openApp();
    const topicIds = Array.from({ length: 1_000 }, (_, index) => `top_${index}`.padEnd(16, 'x'));
    const large = { ...filters, topicIds };
    expect(app.saveSearchTemplate({ id: 'sea_1', name: 'Large', filters: large })).toBe(false);
    expect(known(app)).toEqual({});
    expect(add(app, 'sea_2')).toBe(true);
    await isStored(app, { [setting('sea_2')]: {} });
  });

  it('that a later version has written stay as they are', async () => {
    const newer = { name: 'Newer', workspace: 'main', order: 1, filters: { colors: ['red'] } };
    const app = await openApp();
    await app.gateway.saveSettings({ [setting('sea_new')]: newer });
    void app.exchangeNow();
    await isKnown(app, { [setting('sea_new')]: newer });
    add(app, 'sea_1');
    add(app, 'sea_2');
    app.moveSearchTemplate('sea_2', -1);
    await isStored(app, {
      [setting('sea_new')]: newer,
      [setting('sea_1')]: { order: 2 },
      [setting('sea_2')]: { order: 1 },
    });
  });

  it('keep their place when they are changed', async () => {
    const app = await openApp();
    add(app, 'sea_1');
    add(app, 'sea_2');
    add(app, 'sea_1', 'Renamed');
    await isStored(app, {
      [setting('sea_1')]: { name: 'Renamed', order: 1 },
      [setting('sea_2')]: { order: 2 },
    });
  });

  it('are in a backup, those of Draft as well, and come back with it', async () => {
    const app = await openApp();
    add(app, 'sea_1', 'Before');
    const ofDraft = { name: 'Draft', workspace: 'draft', order: 1, filters };
    await app.gateway.saveSettings({ [setting('sea_draft')]: ofDraft });
    void app.exchangeNow();
    await isKnown(app, { [setting('sea_draft')]: ofDraft });
    await isStored(app, { [setting('sea_1')]: { name: 'Before' } });
    const { file } = await app.createBackup();
    add(app, 'sea_1', 'After');
    app.deleteSearchTemplate('sea_1');
    add(app, 'sea_2');

    const { settings, source, ...snapshot } = await app.readBackup(file);
    await app.replaceWorkspace(snapshot, { source, settings });
    await isStored(await openApp(), {
      [setting('sea_1')]: { name: 'Before' },
      [setting('sea_2')]: { name: 'sea_2' },
      [setting('sea_draft')]: ofDraft,
    });
  });
});

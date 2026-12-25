import { beforeEach, describe, expect, it, vi } from 'vitest';
import { markdownToBlocks } from '@/domain';
import { MIGRATIONS } from './migrations';
import { damage, nextDatabase, openApp, openTab, resetBrowser } from './testing-tabs';
import { openZip } from './zip';

beforeEach(resetBrowser);

const current = MIGRATIONS.at(-1)!.version;

/** Notes that are stored, and one that could not be saved before the app was closed. */
async function createNotes(name: string) {
  const app = await openApp(name);
  const stored = app.addConcept('Stored', { documentId: 'doc_1' });
  app.saveDocument('doc_1', markdownToBlocks('Years of notes'));
  app.addAttachment(new File(['png'], 'diagram.png', { type: 'image/png' }));
  await app.persistence.flush();
  app.control.fail = true;
  app.addConcept('Not saved yet');
  app.saveDocument('doc_1', markdownToBlocks('Years of notes, and one more'));
  await app.persistence.flush();
  return stored;
}
const rescue = async (name: string) => (await import('./rescue')).rescueData(name);
const dataOf = async (file: Blob) =>
  JSON.parse(await (await (await openZip(file)).get('data.json')!()).text());

describe('rescuing data without the app', () => {
  it('gives a complete backup, with changes that were not saved', async () => {
    const name = nextDatabase();
    await createNotes(name);
    const { file, problem } = await rescue(name);
    expect(problem).toBeNull();
    const restored = await (await openTab()).readBackup(file);
    expect(restored.collections.concepts.map(({ title }) => title)).toEqual([
      'Stored',
      'Not saved yet',
    ]);
    expect(restored.documents.map(({ plainText }) => plainText)).toEqual([
      'Years of notes, and one more',
    ]);
    expect(await restored.attachments[0]?.blob.text()).toBe('png');
    // Whatever cannot be combined with the rest can still be found by hand.
    const unsaved = [...(await openZip(file)).entries()].filter(([path]) =>
      path.startsWith('unsaved/'),
    );
    expect(unsaved).toHaveLength(1);
    expect(await (await unsaved[0]![1]()).text()).toContain('Not saved yet');
  });

  it('works after an upgrade has failed, in the version the data still has', async () => {
    const name = nextDatabase();
    const stored = await createNotes(name);
    const broken = {
      version: current + 1,
      description: '',
      tables: {
        concepts: () => {
          throw new Error('cannot read this');
        },
      },
    };
    const gateway = (await openTab()).createIndexedDbGateway({
      name,
      migrations: [...MIGRATIONS, broken],
    });
    await expect(gateway.loadWorkspace()).rejects.toThrow('cannot read this');
    const data = await dataOf((await rescue(name)).file);
    expect(data.schemaVersion).toBe(current);
    expect(data.collections.concepts).toMatchObject([stored, { title: 'Not saved yet' }]);
  });

  it('works with data of a newer version, and leaves it alone', async () => {
    const name = nextDatabase();
    const stored = await createNotes(name);
    const newer = {
      version: current + 1,
      description: '',
      newTables: ['flashcards'] as never,
      tables: { concepts: (concept: object) => ({ ...concept, aliases: [] }) },
    };
    const gateway = (await openTab()).createIndexedDbGateway({
      name,
      migrations: [...MIGRATIONS, newer],
    });
    const before = await gateway.loadWorkspace();
    const data = await dataOf((await rescue(name)).file);
    expect(data.schemaVersion).toBe(current + 1);
    expect(data.collections.flashcards).toEqual([]);
    // The unsaved change has an older form that only the newer version can upgrade.
    expect(data.collections.concepts).toEqual([{ ...stored, aliases: [] }]);
    expect(await gateway.loadWorkspace()).toEqual(before);
  });

  it('works when an unsaved change does not fit to a damaged record', async () => {
    const name = nextDatabase();
    await createNotes(name);
    const damaged = { id: 'doc_1', blocks: null, plainText: 'Years of notes', updatedAt: '' };
    await damage(name, 'documents', damaged);
    const { file, problem } = await rescue(name);
    const data = await dataOf(file);
    expect(data.documents).toEqual([damaged]);
    expect(data.collections.concepts).toMatchObject([
      { title: 'Stored' },
      { title: 'Not saved yet' },
    ]);
    // The change that did not fit is there as well, as it was written.
    expect(problem).toContain('1 unsaved change');
    const files = await openZip(file);
    const unsaved = await (await files.get('unsaved/1.json')!()).text();
    expect(unsaved).toContain('Years of notes, and one more');
  });

  it('says so when the file could not be restored as it is', async () => {
    const name = nextDatabase();
    await openApp(name);
    await damage(name, 'documents', { id: 'doc_1', blocks: null, plainText: '', updatedAt: '' });
    const { file, problem } = await rescue(name);
    expect(problem).toContain('documents #1');
    expect((await dataOf(file)).documents).toHaveLength(1);
  });

  it('names images that cannot be read, and does not read earlier data', async () => {
    const name = nextDatabase();
    const app = await openApp(name);
    app.addAttachment(new File(['readable'], 'fine.png', { type: 'image/png' }));
    app.addAttachment(new File(['x'], 'broken.png', { type: 'image/png' }));
    await app.persistence.flush();
    const { arrayBuffer } = Blob.prototype;
    vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
      return this.size === 1 ? Promise.reject(new Error('disk')) : arrayBuffer.call(this);
    });
    const { missingFiles, hasEarlierData } = await rescue(name);
    expect(missingFiles).toEqual(['broken.png']);
    expect(hasEarlierData).toBe(false);
    vi.restoreAllMocks();
    await app.replaceWorkspace(app.emptySnapshot());
    expect((await rescue(name)).hasEarlierData).toBe(true);
  });

  it('says so when there is nothing, and does not create a database', async () => {
    const name = nextDatabase();
    await expect(rescue(name)).rejects.toThrow('no data');
    expect((await indexedDB.databases()).map((database) => database.name)).not.toContain(name);
  });

  it('does not wait forever for another tab', async () => {
    const name = nextDatabase();
    await createNotes(name);
    vi.useFakeTimers();
    vi.spyOn(indexedDB, 'open').mockReturnValue(new EventTarget() as IDBOpenDBRequest);
    const waiting = expect(rescue(name)).rejects.toThrow('Close all other tabs');
    await vi.advanceTimersByTimeAsync(20_000);
    await waiting;
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
});

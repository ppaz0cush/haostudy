import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markdownToBlocks } from '@/domain';
import { runSql } from './testing-server';
import { openApp, openTab, resetBrowser } from './testing-tabs';
import { createZip, openZip } from './zip';

beforeEach(resetBrowser);

describe('a backup', () => {
  it('contains everything, including files and unsaved changes, and can be read back', async () => {
    const app = await openApp({ fail: true });
    const concept = app.addConcept('Redis');
    app.saveDocument('doc_1', markdownToBlocks('Note'));
    app.addAttachment(new File([new Uint8Array([1, 2, 255])], 'a.png', { type: 'image/png' }));

    const { file: backup, problem, missingFiles } = await app.createBackup();
    expect({ problem, missingFiles }).toEqual({ problem: null, missingFiles: [] });
    const restored = await app.readBackup(backup);
    expect(restored.collections.concepts).toEqual([concept]);
    expect(restored.documents[0]?.plainText).toBe('Note');
    const [file] = restored.attachments;
    expect(file).toMatchObject({ name: 'a.png', mimeType: 'image/png' });
    expect([...new Uint8Array(await file!.blob.arrayBuffer())]).toEqual([1, 2, 255]);
  });

  it('does not contain text twice when only the answer to a save got lost', async () => {
    const app = await openApp();
    app.saveDocument('doc_1', markdownToBlocks('Hello'));
    await app.persistence.flush();
    app.saveDocument('doc_1', markdownToBlocks('Hello world'));
    app.control.losesAnswers = true;
    await app.persistence.flush();
    app.control.losesAnswers = false;
    app.control.fail = true;
    app.saveDocument('doc_1', markdownToBlocks('Hello world, how are you?'));
    const { documents } = await app.readBackup((await app.createBackup()).file);
    expect(documents.map(({ plainText }) => plainText)).toEqual(['Hello world, how are you?']);
  });

  it('is reported when it could not be restored, or lacks something', async () => {
    const app = await openApp();
    const broken = app
      .addAttachment(new File(['png'], 'image.png', { type: 'image/png' }))
      .replace('attachment:', '');
    app.addAttachment(new File(['perfect'], 'fine.png', { type: 'image/png' }));
    await app.persistence.flush();
    // The database knows the file, but the storage has lost it.
    await runSql("INSERT INTO files VALUES ('lost', 3, '2026-01-01T00:00:00.000Z')");
    await runSql("UPDATE attachments SET sha256 = 'lost' WHERE id = ?1", broken);
    const incomplete = await app.createBackup();
    expect(incomplete).toMatchObject({ problem: null, missingFiles: ['image.png'] });
    // One broken image must not take everything else with it.
    const restored = await app.readBackup(incomplete.file);
    expect(restored.attachments.map(({ name }) => name)).toEqual(['fine.png']);

    // One that becomes unreadable while the backup is tried is named as well.
    const { arrayBuffer } = Blob.prototype;
    let reads = 0;
    vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
      const isLate = this.size === 7 && ++reads > 1;
      return isLate ? Promise.reject(new Error('disk')) : arrayBuffer.call(this);
    });
    const { missingFiles } = await app.createBackup();
    expect(missingFiles.toSorted()).toEqual(['fine.png', 'image.png']);
  });

  it('says that this version could not restore it', async () => {
    const app = await openApp();
    // As after going back to a version that did not know a field yet.
    app.addQuestion('Asked with a newer version');
    await app.persistence.flush();
    await runSql("UPDATE questions SET status = 'forgotten'");
    const { problem } = await app.createBackup();
    expect(problem).toMatch(/questions #1, status/);
  });

  it('contains everything else when an unsaved change does not fit to a damaged record', async () => {
    const app = await openApp();
    app.saveDocument('doc_1', markdownToBlocks('Note'));
    app.addConcept('Redis');
    await app.persistence.flush();
    await runSql("UPDATE documents SET blocks = 'null'");
    app.control.fail = true;
    app.saveDocument('doc_1', markdownToBlocks('Note, and one more'));
    const { file, problem } = await app.createBackup();
    expect(problem).toContain('1 unsaved change');
    const data = await (await openZip(file)).get('data.json')!();
    expect(await data.text()).toContain('Redis');
  });

  it('contains all knowledge when only the settings cannot be read', async () => {
    const app = await openApp();
    app.addConcept('Redis');
    app.disturbed.loadSettings = () => Promise.reject(new Error('The server is not reachable'));
    const { file, problem } = await app.createBackup();
    expect(problem).toContain('Settings such as the theme could not be read');
    expect((await app.readBackup(file)).collections.concepts).toHaveLength(1);
  });

  it('of earlier data is tried as well', async () => {
    const app = await openApp();
    app.addAttachment(new File(['x'], 'a.png', { type: 'image/png' }));
    app.addConcept('Redis');
    await app.replaceWorkspace(app.emptySnapshot());
    const later = await openApp();
    const { id } = later.useKeptWorkspaces.getState().kept[0]!;
    const { file, problem, missingFiles } = await later.createBackupOfKept(id);
    expect({ problem, missingFiles }).toEqual({ problem: null, missingFiles: [] });
    const { collections, attachments } = await later.readBackup(file);
    expect(collections.concepts).toMatchObject([{ title: 'Redis' }]);
    expect(attachments).toHaveLength(1);
  });

  it('can be restored after it was unpacked and packed again', async () => {
    const app = await openApp();
    const concept = app.addConcept('Redis');
    app.addAttachment(new File(['png'], 'diagram.png', { type: 'image/png' }));
    const files = await openZip((await app.createBackup()).file);
    const unpacked = await Promise.all(
      [...files].map(async ([path, read]) => ({ path, content: await read() })),
    );
    // Most programs put the folder itself into the archive, and macOS adds files of its own.
    const repacked = await createZip([
      { path: '__MACOSX/backup/._data.json', content: new Blob(['']) },
      ...unpacked.map(({ path, content }) => ({ path: `my backup/${path}`, content })),
    ]);
    const restored = await app.readBackup(repacked.file);
    expect(restored.collections.concepts).toEqual([concept]);
    expect(await restored.attachments[0]?.blob.text()).toBe('png');
    expect(restored.missingFiles).toEqual([]);

    // Windows PowerShell separates folders with backslashes.
    const { file } = await createZip(
      unpacked.map(({ path, content }) => ({
        path: `my backup\\${path.replace('/', '\\')}`,
        content,
      })),
    );
    expect((await app.readBackup(file)).attachments).toHaveLength(1);

    // The records alone are worth restoring, too, if the user knows that the images are missing.
    const alone = await app.readBackup(await files.get('data.json')!());
    expect(alone.collections.concepts).toEqual([concept]);
    expect(alone.missingFiles).toEqual(['diagram.png']);
  });

  it('explains why a file cannot be restored', async () => {
    const tab = await openTab();
    await expect(tab.readBackup(new Blob(['{}']))).rejects.toThrow('not a HaoStudy backup');
    const complete = await (await openApp()).createBackup();
    const cutOff = complete.file.slice(0, complete.file.size - 40);
    await expect(tab.readBackup(cutOff)).rejects.toThrow('not downloaded completely');
    const backup = {
      app: 'haostudy',
      schemaVersion: 1,
      exportedAt: '',
      collections: { topics: [{ id: 'top_1', name: 7 }] },
      documents: [],
      attachments: [],
    };
    await expect(tab.readBackup(new Blob([JSON.stringify(backup)]))).rejects.toThrow(
      /topics #1, name/,
    );
    await expect(
      tab.readBackup(new Blob([JSON.stringify({ ...backup, schemaVersion: 99 })])),
    ).rejects.toThrow('newer version');
    // This tab shows the main workspace.
    for (const [name, origin] of [
      ['haostudy-draft', 'Draft'],
      ['haostudy-wiki', 'the Wiki'],
      ['haostudy-tech', 'Tech'],
      ['haostudy-life', 'Life'],
    ]) {
      await expect(
        tab.readBackup(new Blob([JSON.stringify({ ...backup, app: name })])),
      ).rejects.toThrow(`This backup is from ${origin}. Go there to restore it`);
    }
  });

  it('is available when the app is broken, with the changes that this browser could not save', async () => {
    const app = await openApp();
    app.addConcept('Redis');
    await app.persistence.flush();
    app.control.fail = true;
    app.addConcept('Not saved yet');
    await app.persistence.flush();
    const { file, problem } = await app.rescueData();
    expect(problem).toBeNull();
    expect((await app.readBackup(file)).collections.concepts).toMatchObject([{ title: 'Redis' }]);
    const files = await openZip(file);
    expect(await (await files.get('unsaved/1.json')!()).text()).toContain('Not saved yet');

    // Without the server, there is at least what only this browser has.
    app.control.isOffline = true;
    const offline = await app.rescueData();
    expect(offline.problem).toContain('not reachable');
    const [name] = [...(await openZip(offline.file)).keys()].filter((path) => path !== 'data.json');
    expect(name).toBe('unsaved/1.json');
  });
});

describe('the Wiki', () => {
  // The tabs of a test are in the workspace of the address.
  beforeEach(() => vi.stubGlobal('location', { pathname: '/wiki' }));
  afterEach(() => vi.stubGlobal('location', undefined));

  const kindsInWiki = () =>
    runSql(
      `SELECT id FROM relationship_types
       WHERE workspace_id IN (SELECT id FROM workspaces WHERE status LIKE '%-wiki')`,
    );

  it('begins without the kind of connection that every other workspace needs', async () => {
    const app = await openApp();
    app.addConcept('URL shortener');
    expect(await app.persistence.flush()).toBe(true);
    expect((await openApp({ on: 2 })).useEntities.getState()).toMatchObject({
      concepts: { size: 1 },
      relationshipTypes: { size: 0 },
    });
    expect(await kindsInWiki()).toEqual([]);
  });

  it('gets its backup back, which changes nothing about the others and the settings', async () => {
    const app = await openApp();
    const concept = app.addConcept('URL shortener');
    app.saveDocument('doc_1', markdownToBlocks('Note'));
    await app.persistence.flush();
    const { file, problem } = await app.createBackup();
    expect(problem).toBeNull();
    const { missingFiles, settings, source, ...backup } = await app.readBackup(file);
    expect({ missingFiles, settings }).toEqual({ missingFiles: [], settings: {} });

    const { snapshot, repairs } = app.fitSnapshot(backup);
    expect(repairs).toEqual([]);
    await app.gateway.replaceAll(snapshot, { source });
    const restored = await openApp();
    expect(restored.useEntities.getState().concepts.get(concept.id)).toEqual(concept);
    expect(restored.useKeptWorkspaces.getState().kept).toHaveLength(1);
    expect(await kindsInWiki()).toEqual([]);
    const statuses = await runSql('SELECT status FROM workspaces ORDER BY status');
    expect(statuses.map(({ status }) => status)).toEqual([
      'current',
      'current-life',
      'current-tech',
      'current-wiki',
      'draft-current',
      'kept-wiki',
    ]);

    vi.stubGlobal('location', { pathname: '/draft' });
    await expect((await openTab()).readBackup(file)).rejects.toThrow(
      'This backup is from the Wiki',
    );
  });
});

describe.each(['tech', 'life'])('%s', (space) => {
  beforeEach(() => vi.stubGlobal('location', { pathname: `/${space}` }));
  afterEach(() => vi.stubGlobal('location', undefined));

  it('gets its backup back, with its own kinds of line, and nobody else can restore it', async () => {
    const app = await openApp();
    const concept = app.addConcept('Redis');
    const { relationshipTypes } = app.useEntities.getState();
    expect(relationshipTypes.has('rlt_uses')).toBe(true);
    expect(relationshipTypes.has('rlt_asks-about')).toBe(space === 'tech');
    app.saveDocument('doc_1', markdownToBlocks('Note'));
    expect(await app.persistence.flush()).toBe(true);
    const { file, problem } = await app.createBackup();
    expect(problem).toBeNull();

    const { missingFiles: _, settings, source, ...backup } = await app.readBackup(file);
    expect(settings).toEqual({});
    const { snapshot, repairs } = app.fitSnapshot(backup);
    expect(repairs).toEqual([]);
    await app.gateway.replaceAll(snapshot, { source });
    const restored = (await openApp()).useEntities.getState();
    expect(restored.concepts.get(concept.id)).toEqual(concept);
    expect(restored.relationshipTypes).toEqual(relationshipTypes);

    vi.stubGlobal('location', { pathname: space === 'tech' ? '/life' : '/tech' });
    const other = await openTab();
    await expect(other.readBackup(file)).rejects.toThrow('This backup is from');
    vi.stubGlobal('location', { pathname: '/main' });
    await expect((await openTab()).readBackup(file)).rejects.toThrow('This backup is from');
  });
});

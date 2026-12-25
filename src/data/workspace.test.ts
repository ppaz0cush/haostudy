import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FALLBACK_RELATIONSHIP_TYPE_ID,
  markdownToBlocks,
  updateConcepts,
  type RichDocument,
} from '@/domain';
import { connect, runSql } from './testing-server';
import { openApp, openTab, resetBrowser, type App } from './testing-tabs';

beforeEach(resetBrowser);

const journals = () => JSON.stringify(Object.entries(localStorage));
const titles = (app: App) =>
  [...app.useEntities.getState().concepts.values()].map(({ title }) => title).toSorted();
const kept = (app: App) => app.useKeptWorkspaces.getState().kept;
const image = (id: string) => ({
  id: `block-${id}`,
  type: 'image',
  props: { url: `attachment:${id}` },
  children: [],
});

describe('starting', () => {
  it('shows what was saved, wherever it was', async () => {
    const first = await openApp();
    const concept = first.addConcept('Redis');
    first.saveDocument('doc_1', markdownToBlocks('Hello **world**'));
    expect(await first.persistence.flush()).toBe(true);

    const second = await openApp({ on: 2 });
    const { concepts, relationshipTypes } = second.useEntities.getState();
    expect(concepts.get(concept.id)).toEqual(concept);
    expect(relationshipTypes.has(FALLBACK_RELATIONSHIP_TYPE_ID)).toBe(true);
    await second.loadDocument('doc_1');
    expect(second.getCachedDocument('doc_1')).toEqual(first.getCachedDocument('doc_1'));
  });

  it('says so when there is no data yet, and fails when that is not known', async () => {
    await runSql("UPDATE workspaces SET status = 'kept'");
    const tab = await openTab();
    expect(await tab.startWorkspace(tab.gateway)).toBe(false);
    const network = { losesAnswers: false, fail: false, gate: null, latency: 0 };
    const offline = await openTab({ ...network, isOffline: true });
    await expect(offline.startWorkspace(offline.disturbed)).rejects.toThrow('not reachable');
  });

  it('recovers changes that could not be saved before the tab was closed', async () => {
    const first = await openApp();
    const redis = first.addConcept('Redis');
    await first.persistence.flush();

    const offline = await openApp({ fail: true });
    offline.transact({ label: 'Rename' }, (tx) =>
      updateConcepts(tx, [redis.id], { title: 'Redis 8' }),
    );
    const added = offline.addConcept('Valkey');
    offline.saveDocument('doc_1', markdownToBlocks('Unsaved note'));
    expect(await offline.persistence.flush()).toBe(false);
    expect(offline.useSaveStatus.getState()).toMatchObject({
      phase: 'error',
      error: 'The database is full',
    });
    offline.close();

    const recovered = await openApp();
    const { concepts } = recovered.useEntities.getState();
    expect(concepts.get(redis.id)?.title).toBe('Redis 8');
    expect(concepts.get(added.id)?.title).toBe('Valkey');
    // The recovered document is shown even before it is saved; the stored one would be older.
    await recovered.loadDocument('doc_1');
    expect(recovered.getCachedDocument('doc_1')?.plainText).toBe('Unsaved note');
    await recovered.persistence.flush();
    expect(journals()).toBe('[]');
  });

  it('works although an unsaved change does not fit to a damaged record', async () => {
    const app = await openApp();
    app.saveDocument('doc_1', markdownToBlocks('Note'));
    await app.persistence.flush();
    app.control.fail = true;
    app.saveDocument('doc_1', markdownToBlocks('Note, and one more'));
    app.addConcept('Not saved yet');
    await app.persistence.flush();
    app.close();
    await runSql("UPDATE documents SET blocks = 'null'");

    const next = await openApp();
    expect(titles(next)).toEqual(['Not saved yet']);
    await next.persistence.flush();
    next.close();
    // The change that did not fit is not thrown away, and the others are not repeated.
    expect(journals()).toContain('Note, and one more');
    expect(journals()).not.toContain('Not saved yet');
    // Not even when it is started again.
    expect(titles(await openApp())).toEqual(['Not saved yet']);
    expect(journals()).toContain('Note, and one more');
  });

  it('shows everything from the same moment, although others save while it loads', async () => {
    const app = await openApp();
    const redis = app.addConcept('Redis');
    await app.persistence.flush();
    const { createConnection, createServerGateway } = await openTab();
    const connection = connect(createConnection);
    let hasSaved = false;
    const gateway = createServerGateway({
      ...connection,
      async get<T>(path: string): Promise<T> {
        const answer = await connection.get<T>(path);
        if (path.includes('/records/concepts') && !hasSaved) {
          hasSaved = true;
          app.transact({ label: 'Rename' }, (tx) =>
            updateConcepts(tx, [redis.id], { title: 'Redis 8' }),
          );
          app.addConcept('Valkey');
          await app.persistence.flush();
        }
        return answer;
      },
    });
    const { collections, position } = (await gateway.loadWorkspace())!;
    expect(collections.concepts.map(({ title }) => title).toSorted()).toEqual([
      'Redis 8',
      'Valkey',
    ]);
    expect(position).toEqual(app.currentPosition());
  });
});

describe('replaced data', () => {
  it('stays, including unsaved changes, however often everything is replaced', async () => {
    const first = await openApp();
    first.addConcept('Years of knowledge');
    await first.replaceWorkspace(first.emptySnapshot());

    const second = await openApp();
    expect(titles(second)).toEqual([]);
    second.addConcept('The wrong file');
    await second.replaceWorkspace(second.emptySnapshot());

    const third = await openApp();
    expect(kept(third).map(({ counts }) => counts.concepts)).toEqual([1, 1]);
    await third.bringBackWorkspace(kept(third)[1]!.id);
    const fourth = await openApp();
    expect(titles(fourth)).toEqual(['Years of knowledge']);
    // What is current now is not listed a second time.
    expect(kept(fourth)).toHaveLength(2);
    await fourth.bringBackWorkspace(kept(fourth)[1]!.id);
    expect(titles(await openApp())).toEqual(['The wrong file']);
  });

  it('is only deleted on request', async () => {
    const app = await openApp();
    app.addConcept('Not needed');
    await app.replaceWorkspace(app.emptySnapshot());
    const later = await openApp();
    const [entry] = kept(later);
    await later.deleteKeptWorkspace(entry!.id);
    expect(kept(later)).toEqual([]);
    await expect(later.gateway.bringBack(entry!.id)).rejects.toThrow('no longer stored');
    expect(kept(await openApp())).toEqual([]);
  });

  it('is recognized when the same is imported a second time', async () => {
    const first = await openApp();
    expect(first.findEarlierImport('backup:1')).toBeNull();
    await first.replaceWorkspace(first.emptySnapshot(), { source: 'backup:1' });

    const second = await openApp();
    const at = expect.stringMatching(/^\d{4}-/) as string;
    expect(second.findEarlierImport('backup:1')).toEqual({ isCurrent: true, at });
    expect(second.findEarlierImport('backup:2')).toBeNull();
    await second.replaceWorkspace(second.emptySnapshot());

    const third = await openApp();
    expect(third.findEarlierImport('backup:1')).toEqual({ isCurrent: false, at });
    await third.deleteKeptWorkspace(kept(third)[0]!.id);
    expect(third.findEarlierImport('backup:1')).toBeNull();
  });

  it('is complete, with its files', async () => {
    const app = await openApp();
    const url = app.addAttachment(new File(['png'], 'diagram.png', { type: 'image/png' }));
    const id = url.replace('attachment:', '');
    app.saveDocument('doc_1', [image(id)]);
    app.addConcept('Redis', { documentId: 'doc_1' });
    await app.replaceWorkspace(app.emptySnapshot());
    const later = await openApp();
    const { attachments, documents, collections, missingFiles } = await later.gateway.exportAll(
      kept(later)[0]!.id,
    );
    expect(collections.concepts).toMatchObject([{ title: 'Redis' }]);
    expect(documents).toHaveLength(1);
    expect(missingFiles).toEqual([]);
    expect(await attachments[0]?.blob.text()).toBe('png');
  });
});

describe('importing', () => {
  const dates = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' };
  const document = (id: string, text: string): RichDocument => ({
    id,
    format: 'blocks',
    formatVersion: 1,
    ...dates,
    blocks: markdownToBlocks(text),
    plainText: text,
  });

  it('reports its progress, and stores everything exactly as it was', async () => {
    const app = await openApp();
    const redis = app.addConcept('Redis');
    const steps: number[] = [];
    const snapshot = {
      ...app.emptySnapshot({ concepts: [{ ...redis, documentId: 'doc_1' }] }),
      documents: [document('doc_1', 'In-memory')],
    };
    await app.gateway.replaceAll(snapshot, { onProgress: (done) => void steps.push(done) });
    expect(steps.at(-1)).toBe(1);
    expect(steps).toEqual(steps.toSorted((a, b) => a - b));
    const { documents, collections } = await app.gateway.exportAll();
    expect(documents).toEqual(snapshot.documents);
    expect(collections.concepts).toEqual(snapshot.collections.concepts);
  });

  it('repairs what no database can store, half an emoji and characters that end a text, and nothing else', async () => {
    const app = await openApp();
    const cut = 'Cut in the middle of 😀'.slice(0, -1);
    const pasted = { description: 'From a\0 terminal\0' };
    const redis = { ...app.addConcept('Redis'), ...pasted, title: cut, documentId: 'doc_1' };
    const snapshot = {
      ...app.emptySnapshot({ concepts: [redis] }),
      documents: [document('doc_1', cut)],
    };
    await app.gateway.replaceAll(snapshot);
    const { documents, collections } = await app.gateway.exportAll();
    expect(collections.concepts[0]?.title).toBe('Cut in the middle of \uFFFD');
    expect(collections.concepts[0]?.description).toBe('From a terminal');
    expect(documents[0]?.blocks).toEqual(snapshot.documents[0]?.blocks);
  });

  it('accepts values that the editor of the browser stored and JSON writes in another way', async () => {
    const app = await openApp();
    const table = {
      ...document('doc_1', ''),
      blocks: [
        {
          id: 'b1',
          type: 'table',
          props: { textColor: undefined },
          content: { type: 'tableContent' as const, columnWidths: [undefined, 120], rows: [] },
          children: [],
        },
      ],
    };
    await app.gateway.replaceAll({ ...app.emptySnapshot(), documents: [table] });
    const { documents } = await app.gateway.exportAll();
    expect(documents[0]?.blocks[0]?.content).toMatchObject({ columnWidths: [null, 120] });
  });

  it('changes nothing when something is not stored as it was', async () => {
    const app = await openApp();
    app.addConcept('Years of knowledge');
    await app.persistence.flush();
    const strange = { ...app.addConcept('Redis'), mood: 'A field that nobody knows' };
    await expect(
      app.gateway.replaceAll(app.emptySnapshot({ concepts: [strange] })),
    ).rejects.toThrow(/did not store everything as it is: 1 of 1 concepts/);
    expect(titles(await openApp())).toContain('Years of knowledge');
  });

  it('changes nothing when the data contradicts itself', async () => {
    const app = await openApp();
    app.addConcept('Years of knowledge');
    await app.persistence.flush();
    const redis = { ...app.addConcept('Redis'), topicIds: ['top_missing'] };
    await expect(app.gateway.replaceAll(app.emptySnapshot({ concepts: [redis] }))).rejects.toThrow(
      'refers to something that does not exist',
    );
    expect(titles(await openApp())).toContain('Years of knowledge');
  });
});

describe('cleaning up', () => {
  const HOURS = 2 * 60 * 60_000;

  it('finds and deletes only content that nothing refers to', async () => {
    const app = await openApp();
    const [used, unused] = ['used.png', 'unused.png'].map((name) =>
      app.addAttachment(new File([name], name, { type: 'image/png' })).replace('attachment:', ''),
    ) as [string, string];
    app.saveDocument('doc_used', [image(used)]);
    app.saveDocument('doc_unused', [image(unused)]);
    app.addConcept('Redis', { documentId: 'doc_used' });
    await app.persistence.flush();

    // Something written just now may belong to another tab's unsaved concept.
    expect((await app.findUnusedContent()).documentIds).toEqual([]);
    const later = Date.now() + HOURS;
    const found = await app.findUnusedContent(later);
    expect(found).toEqual({
      documentIds: ['doc_unused'],
      drawingIds: [],
      attachmentIds: [unused],
    });
    expect(await app.deleteUnusedContent(found, later)).toBe(true);
    expect(await app.gateway.getContent('documents', 'doc_unused')).toBeUndefined();
    expect(await app.gateway.getContent('documents', 'doc_used')).toBeDefined();
  });

  it('leaves alone what a change needs that could not be recovered yet', async () => {
    const app = await openApp();
    const [needed, unused] = ['a.png', 'b.png'].map((name) =>
      app.addAttachment(new File([name], name, { type: 'image/png' })).replace('attachment:', ''),
    ) as [string, string];
    app.saveDocument('doc_1', markdownToBlocks('Note'));
    app.addConcept('Redis', { documentId: 'doc_1' });
    await app.persistence.flush();
    app.control.fail = true;
    app.saveDocument('doc_1', [image(needed)]);
    await app.persistence.flush();
    app.close();
    await runSql("UPDATE documents SET blocks = 'null'");

    const next = await openApp();
    // The damaged document is in use, and must not prevent cleaning up the rest either.
    expect(await next.findUnusedContent(Date.now() + HOURS)).toEqual({
      documentIds: [],
      drawingIds: [],
      attachmentIds: [unused],
    });
  });

  it('works when the clock of the computer was set back since', async () => {
    const app = await openApp();
    app.saveDocument('doc_unused', markdownToBlocks('Not needed'));
    await app.persistence.flush();
    const later = Date.now() + HOURS;
    const unused = await app.findUnusedContent(later);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - 60_000 });
    expect(await app.deleteUnusedContent(unused, later)).toBe(true);
    vi.useRealTimers();
    expect(await app.gateway.getContent('documents', 'doc_unused')).toBeUndefined();
  });
});

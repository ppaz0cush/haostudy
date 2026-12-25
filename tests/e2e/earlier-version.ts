import type { Page } from '@playwright/test';

const dates = { createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z' };
export const oldConcept = {
  ...dates,
  id: 'cpt_old',
  title: 'Years of notes',
  description: '  Spaces and  mistaks stay ',
  documentId: 'doc_old',
  topicIds: ['top_gone'],
  references: [],
  status: 'needs-review',
  priority: 'high',
  archivedAt: null,
  datesSetAt: null,
};
const oldDocument = {
  ...dates,
  id: 'doc_old',
  format: 'blocks',
  formatVersion: 1,
  blocks: [
    {
      id: 'b1',
      type: 'paragraph',
      props: {},
      content: [{ type: 'text', text: 'Written long ago', styles: { bold: true } }],
      children: [],
    },
    { id: 'b2', type: 'image', props: { url: 'attachment:att_old', caption: '' }, children: [] },
  ],
  plainText: 'Written long ago',
};

/** The data of a version from before the server, as it is in the browser of the user. */
export async function fillBrowser(page: Page): Promise<void> {
  // The database belongs to the address, so it can be filled before the app starts.
  await page.goto('/favicon.svg');
  await page.evaluate(
    ([concept, document]) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('haostudy', 40);
        const tables = ['concepts', 'documents', 'drawings', 'attachments', 'questions', 'boards'];
        request.addEventListener('upgradeneeded', () => {
          for (const name of tables) request.result.createObjectStore(name, { keyPath: 'id' });
          request.result.createObjectStore('meta', { keyPath: 'key' });
        });
        request.addEventListener('error', () => reject(request.error));
        request.addEventListener('success', () => {
          const transaction = request.result.transaction([...tables, 'meta'], 'readwrite');
          transaction.objectStore('concepts').put(concept);
          transaction.objectStore('documents').put(document);
          const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/>';
          transaction.objectStore('attachments').put({
            id: 'att_old',
            name: 'old.svg',
            mimeType: 'image/svg+xml',
            size: svg.length,
            blob: new Blob([svg], { type: 'image/svg+xml' }),
            createdAt: concept.createdAt,
          });
          const meta = transaction.objectStore('meta');
          meta.put({ key: 'workspace', id: 'w1', replacedAt: null });
          const counts = { concepts: 1, questions: 0, boards: 0 };
          const at = '2025-11-03T10:00:00.000Z';
          meta.put({ key: 'kept:k1', id: 'k1', at, reason: 'replaced', schemaVersion: 4, counts });
          const empty = ['topics', 'relationshipTypes', 'relationships', 'boards', 'boardNodes'];
          const collections = Object.fromEntries(
            [...empty, 'questions', 'questionReviews', 'savedViews'].map((name) => [name, []]),
          );
          const snapshot = {
            collections: { ...collections, concepts: [{ ...concept, documentId: null }] },
            documents: [],
            drawings: [],
            attachments: [],
          };
          meta.put({ key: 'kept-content:k1', snapshot });
          transaction.addEventListener('complete', () => {
            request.result.close();
            resolve();
          });
        });
        const late = { ...concept, id: 'cpt_late', title: 'Never stored', documentId: null };
        const entries = [{ table: 'concepts', id: 'cpt_late', value: late, at: concept.updatedAt }];
        localStorage.setItem(
          'haostudy:unsaved:abc',
          JSON.stringify({ version: 4, workspaceId: 'w1', entries }),
        );
      }),
    [oldConcept, oldDocument] as const,
  );
}

/** What is in that database now. */
export const storedConcepts = (page: Page): Promise<unknown> =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open('haostudy');
        request.addEventListener('success', () => {
          const all = request.result.transaction('concepts').objectStore('concepts').getAll();
          all.addEventListener('success', () => resolve(all.result));
        });
      }),
  );

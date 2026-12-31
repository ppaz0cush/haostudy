import type { StoredRecords, TableName } from '@/contract';
import type { Article, Id, WikiRecords, WikiTable } from '@/domain';

/**
 * Where the trial of the Wiki keeps everything: one database of this browser, which nothing else knows. It goes away together with
 * the trial.
 */
const NAME = 'haostudy-wiki-trial';

export interface StoredRecord<K extends TableName = TableName> {
  table: K;
  id: Id;
  value: StoredRecords[K];
  /** The batch that wrote it. */
  batch: string | null;
}
export interface StoredWikiRecord {
  table: WikiTable;
  id: Id;
  value: object;
}

let database: Promise<IDBDatabase> | null = null;

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The browser could not read it'));
  });

function openStore(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('records', { keyPath: ['table', 'id'] });
      request.result.createObjectStore('wiki', { keyPath: ['table', 'id'] });
      request.result.createObjectStore('log', { autoIncrement: true });
    };
    request.onsuccess = () => {
      // Another tab starts over.
      request.result.onversionchange = () => {
        request.result.close();
        window.location.reload();
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error('This browser stores nothing'));
  });
  return database;
}

export type StoreName = 'records' | 'wiki' | 'log';

/** Does several things at once or none of them. */
export async function inStore<T>(
  mode: IDBTransactionMode,
  work: (store: (name: StoreName) => IDBObjectStore) => Promise<T>,
): Promise<T> {
  const transaction = (await openStore()).transaction(['records', 'wiki', 'log'], mode);
  const finished = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Nothing was stored'));
  });
  // Whoever awaits `work` hears of its failure first.
  finished.catch(() => {});
  const result = await work((name) => transaction.objectStore(name));
  await finished;
  return result;
}

export const request = done;

/** In the first days of the trial, articles were inside of each other. Whatever was in a template is one, too. */
type EarlierArticle = Article & { parentId?: Id | null };

function flattened(articles: ReadonlyMap<Id, EarlierArticle>): ReadonlyMap<Id, Article> {
  const isOfTemplate = ({ isTemplate, parentId }: EarlierArticle, depth = 0): boolean => {
    const parent = parentId ? articles.get(parentId) : undefined;
    return (
      Boolean(isTemplate) || (parent !== undefined && depth < 50 && isOfTemplate(parent, depth + 1))
    );
  };
  return new Map(
    [...articles].map(([id, article]) => {
      const { parentId: _none, ...rest } = article;
      const isTemplate = isOfTemplate(article) && { isTemplate: true };
      return [id, { ...rest, ...isTemplate, subpageIds: rest.subpageIds ?? [] }];
    }),
  );
}

export async function readWiki(): Promise<WikiRecords> {
  const all = await inStore('readonly', (store) =>
    done(store('wiki').getAll() as IDBRequest<StoredWikiRecord[]>),
  );
  const of = (table: WikiTable) =>
    new Map(all.filter((record) => record.table === table).map(({ id, value }) => [id, value]));
  return {
    articles: flattened(of('articles') as ReadonlyMap<Id, EarlierArticle>),
    diagrams: of('diagrams'),
    layers: of('layers'),
    boxNotes: of('boxNotes'),
  } as WikiRecords;
}

/** Forgets everything, also what other tabs show. */
export async function deleteStore(): Promise<void> {
  const open = await openStore();
  open.onversionchange = null;
  open.close();
  await new Promise<void>((resolve, reject) => {
    const deletion = indexedDB.deleteDatabase(NAME);
    deletion.onsuccess = () => resolve();
    deletion.onerror = () => reject(deletion.error ?? new Error('It could not be deleted'));
  });
}

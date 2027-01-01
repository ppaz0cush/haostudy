import {
  createFolder,
  deleteFolder,
  itemsIn,
  moveFolder,
  renameFolder,
  tableViewsIn,
  type Id,
} from '@/domain';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { toPage, type Page, type PageRequest } from '../shared/pages';
import { read } from '../shared/read';
import { notFound, requireReferences } from '../shared/references';
import { all } from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import type { WorkingCopy } from '../shared/working-copy';
import { toFolder, type FolderAnswer, type FolderChange, type NewFolder } from './schema';

/** As the left side shows them: each one is followed by what is in it. There are never many, so all of them are read. */
async function readFolders(db: D1Database): Promise<FolderAnswer[]> {
  const { folders, tableViews } = await read(db, {
    folders: all('folders'),
    tableViews: all('tableViews'),
  });
  const found = new Map(folders.map((folder) => [folder.id, folder]));
  const known = new Map(folders.map(({ id, value }) => [id, value]));
  const views = tableViews.map(({ value }) => value);
  const below = (parentId: Id | null): FolderAnswer[] =>
    itemsIn(known, parentId).flatMap(({ id }) => [
      toFolder(found.get(id)!, tableViewsIn(views, id)),
      ...below(id),
    ]);
  return below(null);
}

export async function listFolders(
  db: D1Database,
  { limit, offset }: PageRequest,
): Promise<Page<FolderAnswer>> {
  const folders = await readFolders(db);
  return toPage(folders.slice(offset, offset + limit), folders.length, offset);
}

export async function getFolder(db: D1Database, id: Id): Promise<FolderAnswer> {
  const folder = (await readFolders(db)).find((one) => one.id === id);
  if (!folder) throw notFound('folders', id);
  return folder;
}

const answerFrom = (copy: WorkingCopy, id: Id): FolderAnswer =>
  toFolder(copy.found('folders', id), tableViewsIn(copy.list('tableViews'), id));

/** Both are small, and where a folder can be depends on all of them. */
const LOAD = [all('folders'), all('tableViews')];

export const newFolder = ({ order, ...draft }: NewFolder): Step<FolderAnswer> => ({
  load: LOAD,
  change: (copy) => {
    requireReferences(copy, 'folders', 'body.parentId', draft.parentId ? [draft.parentId] : []);
    const { id } = createFolder(copy, draft)!;
    if (order !== undefined) copy.update('folders', id, { order });
    return answerFrom(copy, id);
  },
});

export const addFolder = (editor: Editor, draft: NewFolder): Promise<FolderAnswer> =>
  edit(editor, newFolder(draft));

export const folderChange = (
  id: Id,
  { name, parentId, order }: FolderChange,
): RecordStep<'folders', FolderAnswer> => ({
  table: 'folders',
  id,
  load: LOAD,
  change: (copy, folder) => {
    requireReferences(copy, 'folders', 'body.parentId', parentId ? [parentId] : []);
    if (name !== undefined && name !== folder.name) renameFolder(copy, id, name);
    if (parentId !== undefined && !moveFolder(copy, id, parentId)) {
      throw new ApiError(
        'inconsistent',
        `body.parentId: "${parentId}" is in this folder itself, so it cannot be around it`,
      );
    }
    if (order !== undefined && order !== copy.get('folders', id)?.order) {
      copy.update('folders', id, { order });
    }
    return answerFrom(copy, id);
  },
});

export const changeFolder = (
  editor: Editor,
  id: Id,
  change: FolderChange,
): Promise<FolderAnswer> => editRecord(editor, folderChange(id, change));

/** With the folders and table views in it. No concept is deleted, because none is in a folder. */
export const removalOfFolders = (ids: readonly Id[]): Removal => ({
  load: LOAD,
  change: (copy) => ids.forEach((id) => deleteFolder(copy, id)),
});

export const removeFolder = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'folders', id, removalOfFolders([id]));

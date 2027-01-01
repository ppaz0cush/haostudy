import type { WorkspaceCollections } from '@/contract';
import {
  attachmentIdFromUrl,
  circleWith,
  COLLECTION_NAMES,
  isSame,
  keysOf,
  type DocBlock,
  type Folder,
  type Id,
  type Topic,
} from '@/domain';
import { runSql } from '../testing-server';
import type { App } from '../testing-tabs';
import { WORD } from './typed-words';
import { findEarlierWords, findStoredWords, findUnsavedWords } from './whereabouts';
import { listsOf, type OpenTab, type World } from './world';

/** Everything that must be true when nothing disturbs the tabs any more. Returns what is not. */
export async function findProblems(world: World): Promise<string[]> {
  // One for all of them, because each reads from the data that was current when it was asked for the last time.
  const { gateway } = world.tabs[0]!.app;
  const stored = (await gateway.loadWorkspace())!.collections;
  const tabs = await Promise.all(world.tabs.map((tab) => checkTab(world, tab, gateway, stored)));
  return [
    ...world.problems,
    ...(await findLostWords(world)),
    ...tabs.flat(),
    ...checkRules(stored),
    ...(await findWrongCounts(world)),
    ...(await checkTexts(world)),
  ];
}

/**
 * The most important rule: what was typed is still somewhere, unless the user has replaced it. A text that was deleted
 * or overruled may be in the trash, the history, an earlier version or data that was put aside.
 */
async function findLostWords({ words, computers }: World): Promise<string[]> {
  const found = new Set([
    ...(await findStoredWords()),
    ...(await findEarlierWords()),
    ...computers().flatMap((computer) => [...findUnsavedWords(computer)]),
  ]);
  return words.missingIn(found).map((word) => {
    const { writer, at } = words.originOf(word)!;
    return `${word} is gone. It has appeared in ${writer} after ${(at / 1000).toFixed(3)} s.`;
  });
}

/** What a tab shows is saved, and it knows everything that others have saved. */
async function checkTab(
  { authors, drawings }: World,
  { app, name, isBusy }: OpenTab,
  gateway: App['gateway'],
  stored: WorkspaceCollections,
): Promise<string[]> {
  const problems: string[] = [];
  const compare = (shown: object, theirs: object | null | undefined) => {
    if (isSame(shown, theirs)) return;
    problems.push(`shows ${JSON.stringify(shown)}, but stored is ${JSON.stringify(theirs)}`);
  };
  if (isBusy) problems.push('still waits for something');
  const unsaved = app.persistence.pending().map(({ table, id }) => `${table} ${id}`);
  if (unsaved.length > 0) {
    const { error } = app.useSaveStatus.getState();
    problems.push(`has not saved ${unsaved.join(', ')} (${error})`);
  }
  const shown = listsOf(app);
  for (const collection of COLLECTION_NAMES) {
    const theirs = new Map<Id, object>(stored[collection].map((record) => [record.id, record]));
    for (const record of shown[collection]) {
      compare(record, theirs.get(record.id));
      theirs.delete(record.id);
    }
    for (const id of theirs.keys()) problems.push(`does not show ${collection} ${id}`);
  }
  for (const id of authors.keys()) {
    const document = app.getCachedDocument(id);
    if (document) compare(document, await gateway.getContent('documents', id));
  }
  for (const id of drawings) {
    const drawing = app.getCachedDrawing(id);
    if (drawing) compare(drawing, await gateway.getContent('drawings', id));
  }
  return problems.map((problem) => `${name} ${problem}`);
}

/** Two changes that are both right can break these together. Then the app has to repair the result. */
function checkRules(stored: WorkspaceCollections): string[] {
  const { relationships, relationshipTypes, concepts, tableViews, folders, topics } = stored;
  const problems: string[] = [];
  const existing = new Set(concepts.map(({ id }) => id));
  for (const [key, same] of Map.groupBy(concepts.flatMap(keysOf), String)) {
    if (key && same.length > 1) problems.push(`${same.length} concepts are called ${key}`);
  }
  const kinds = new Set(relationshipTypes.map(({ id }) => id));
  for (const { id, sourceId, targetId, typeId } of relationships) {
    if (!kinds.has(typeId)) problems.push(`${id} has a kind that does not exist`);
    if (!existing.has(sourceId) || !existing.has(targetId)) problems.push(`${id} leads nowhere`);
  }
  const folderIds = new Set(folders.map(({ id }) => id));
  for (const { id, folderId } of tableViews) {
    if (!folderIds.has(folderId)) problems.push(`${id} is in a folder that does not exist`);
  }
  for (const tree of [topics, folders]) {
    const items = new Map<Id, Topic | Folder>(tree.map((item) => [item.id, item]));
    for (const { id, parentId } of tree) {
      if (parentId && !items.has(parentId)) problems.push(`${id} is in something that is gone`);
      if (circleWith(items, id).length > 0) {
        problems.push(`${id} is in a circle`);
      }
    }
  }
  return problems;
}

/** Each result counts once, wherever it was made. That is also true for data that was put aside. */
async function findWrongCounts({ aheadOfResults }: World): Promise<string[]> {
  const rows = await runSql(
    `SELECT c.id, w.status, c.practice_count AS shown, c.practiced_at AS shownLast,
       COUNT(r.id) AS found, MAX(r.practiced_at) AS foundLast
     FROM concepts c JOIN workspaces w ON w.id = c.workspace_id
     LEFT JOIN practice_results r ON r.workspace_id = c.workspace_id AND r.concept_id = c.id
     WHERE w.status NOT LIKE 'importing%'
     GROUP BY c.workspace_id, c.id
     HAVING shown <> found OR shownLast IS NOT foundLast`,
  );
  return rows
    .filter(({ id }) => !aheadOfResults.has(String(id)))
    .map((row) => `The results of a concept are counted wrongly: ${JSON.stringify(row)}`);
}

interface StoredText {
  id: Id;
  workspace: Id;
  status: string;
  blocks: string;
}

async function checkTexts(world: World): Promise<string[]> {
  const texts = (await runSql(
    `SELECT w.id AS workspace, w.status, d.id, d.blocks
     FROM documents d JOIN workspaces w ON w.id = d.workspace_id WHERE w.status NOT LIKE 'importing%'`,
  )) as unknown as StoredText[];
  const { gateway } = world.tabs[0]!.app;
  const problems = texts.map(async (text) => [
    ...findDoubledWords(world, text),
    ...(await findLostFiles(world, text, gateway)),
  ]);
  return (await Promise.all(problems)).flat();
}

/** When two people change the same paragraph, both versions stay. Somebody alone never gets a second one. */
function findDoubledWords({ authors }: World, { id, status, blocks }: StoredText): string[] {
  if (authors.get(id)?.size !== 1) return [];
  const words: readonly string[] = blocks.match(WORD) ?? [];
  const doubled = words.filter((word, index) => words.indexOf(word) < index);
  return doubled.map((word) => `${word} is twice in ${id} (${status})`);
}

/** The files of a text are stored in the same data as the text, with their own content. */
async function findLostFiles(
  { lostFiles }: World,
  { id, workspace, status, blocks }: StoredText,
  gateway: App['gateway'],
): Promise<string[]> {
  const problems: string[] = [];
  for (const { props } of allBlocks(JSON.parse(blocks) as DocBlock[])) {
    const file = attachmentIdFromUrl(String(props.url));
    if (!file || lostFiles.has(file)) continue;
    const found = await runSql(
      'SELECT id FROM attachments WHERE id = ?1 AND workspace_id = ?2',
      file,
      workspace,
    );
    if (found.length === 0) problems.push(`${file} in ${id} (${status}) is not stored`);
    else if (isCurrent(status) && (await gateway.getFile(file).then(readText)) !== props.name) {
      problems.push(`${file} in ${id} has another content`);
    }
  }
  return problems;
}

/** Tech or Life, whichever the tabs show. */
const isCurrent = (status: string) => status.startsWith('current');

const allBlocks = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks.flatMap((block) => [block, ...allBlocks(block.children)]);

const readText = async (file: Blob | undefined | null) => file?.text();

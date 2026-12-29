import type { WorkspaceCollections } from '@/contract';
import {
  attachmentIdFromUrl,
  COLLECTION_NAMES,
  isSame,
  SUBPAGE_SCOPES,
  type DocBlock,
  type Id,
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
  const { boardFrames, boardNodes, boards, relationships, concepts, subpages } = stored;
  const problems: string[] = [];
  const places = new Set<string>();
  for (const { boardId, conceptId } of boardNodes) {
    const place = `${conceptId} is on ${boardId}`;
    if (places.has(place)) problems.push(`${place} twice`);
    places.add(place);
  }
  const [boardIds, frameIds] = [boards, boardFrames].map((all) => new Set(all.map(({ id }) => id)));
  for (const { id, boardId } of boardFrames) {
    if (!boardIds!.has(boardId)) problems.push(`${id} is on a board that does not exist`);
  }
  for (const { id, frameId } of boardNodes) {
    if (frameId && !frameIds!.has(frameId))
      problems.push(`${id} is in a frame that does not exist`);
  }
  const existing = new Set(concepts.map(({ id }) => id));
  for (const { id, sourceId, targetId } of relationships) {
    if (!existing.has(sourceId) || !existing.has(targetId)) problems.push(`${id} leads nowhere`);
  }
  const pages = new Map(subpages.map((subpage) => [subpage.id, subpage]));
  for (const { id, scope, parentId } of subpages) {
    const parent = parentId && pages.get(parentId);
    if (parent && (parent.parentId || parent.scope !== scope)) {
      problems.push(`${id} cannot be in ${parentId}`);
    }
  }
  for (const scope of SUBPAGE_SCOPES) {
    for (const { id, subpageIds } of stored[scope]) {
      if (subpageIds.some((subpageId) => pages.get(subpageId)?.scope !== scope)) {
        problems.push(`${id} is on a page that is not for ${scope}`);
      }
    }
  }
  return problems;
}

/** Each review counts once, wherever it was made. That is also true for data that was put aside. */
async function findWrongCounts({ aheadOfReviews }: World): Promise<string[]> {
  const rows = await runSql(
    `SELECT q.id, w.status, q.review_count AS shown, q.last_reviewed_at AS shownLast,
       COUNT(r.id) AS found, MAX(r.reviewed_at) AS foundLast
     FROM questions q JOIN workspaces w ON w.id = q.workspace_id
     LEFT JOIN question_reviews r ON r.workspace_id = q.workspace_id AND r.question_id = q.id
     WHERE w.status <> 'importing'
     GROUP BY q.workspace_id, q.id
     HAVING shown <> found OR shownLast IS NOT foundLast`,
  );
  return rows
    .filter(({ id }) => !aheadOfReviews.has(String(id)))
    .map((row) => `The reviews of a question are counted wrongly: ${JSON.stringify(row)}`);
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
     FROM documents d JOIN workspaces w ON w.id = d.workspace_id WHERE w.status <> 'importing'`,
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
    else if (status === 'current' && (await gateway.getFile(file).then(readText)) !== props.name) {
      problems.push(`${file} in ${id} has another content`);
    }
  }
  return problems;
}

const allBlocks = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks.flatMap((block) => [block, ...allBlocks(block.children)]);

const readText = async (file: Blob | undefined | null) => file?.text();

import type { WorkspaceSnapshot } from '@/contract';
import { idsIn } from '../ids-in';
import { editConcept, editQuestion, pickConcept, pickQuestion, reviewQuestion } from './records';
import { writeText } from './texts';
import { findJournals } from './whereabouts';
import type { OpenTab, World } from './world';

export const undo = (world: World, tab: OpenTab): void =>
  world.act(tab, 'undoes the last step', 'undoes', () => tab.app.undo());

export const redo = (world: World, tab: OpenTab): void =>
  world.act(tab, 'repeats what was undone', 'undoes', () => tab.app.redo());

export async function restoreFromTrash(world: World, tab: OpenTab): Promise<void> {
  const { entries } = await tab.app.readTrash();
  const entry = world.random.pick(entries);
  if (!entry) return;
  const result = await tab.app.restoreFromTrash(entry.step, 'Restore');
  world.log(`has restored ${JSON.stringify(result?.restored ?? {})} from the trash`, tab.name);
}

/** Opens a dialog. So nobody goes on writing until it is done. */
export async function restoreVersion(world: World, tab: OpenTab): Promise<void> {
  tab.handOver?.();
  const isAnswer = world.random.chance(0.3);
  const record = isAnswer ? pickQuestion(world, tab) : pickConcept(world, tab);
  if (!record) return;
  const owner = { collection: isAnswer ? 'questions' : 'concepts', id: record.id } as const;
  const id = tab.app.textIdOf(owner);
  const { earlier } = await tab.app.readVersions('documents', id);
  const version = world.random.pick(earlier);
  if (!version) return;
  world.noteAuthor(id, tab.name);
  await tab.app.restoreText(owner, version.revision);
  world.log(`has restored version ${version.revision} of ${id}`, tab.name);
}

/**
 * The content of a backup. While the server does not accept a file, the text is stored without it. Then the file is
 * only in backups of the tab that has added it, and the text of another one leads to nothing.
 */
async function exportEverything(world: World, tab: OpenTab): Promise<WorkspaceSnapshot> {
  const journals = world.computers().map(({ storage }) => findJournals(storage));
  const unsaved = world.tabs.map(({ app }) => app.persistence.pending());
  const waiting = idsIn(['file'], [journals, unsaved]);
  const data = await tab.app.currentSnapshot();
  const included = new Set(data.attachments.map(({ id }) => id));
  for (const id of idsIn(['file'], data.documents)) {
    if (waiting.has(id) && !included.has(id)) world.lostFiles.add(id);
  }
  // After failures, a tab saves in small portions. Between two of them, a question is stored already and its reviews are not.
  const reviews = Map.groupBy(data.collections.questionReviews, ({ questionId }) => questionId);
  for (const { id, reviewCount } of data.collections.questions) {
    if (reviewCount > (reviews.get(id)?.length ?? 0)) world.aheadOfReviews.add(id);
  }
  return data;
}

export async function makeBackup(world: World, tab: OpenTab): Promise<void> {
  world.backup = await exportEverything(world, tab);
  world.log('has made a backup', tab.name);
}

const WAYS_TO_WRITE: readonly ((world: World, tab: OpenTab) => void | Promise<void>)[] = [
  editConcept,
  editQuestion,
  reviewQuestion,
  writeText,
];

async function keepWriting(world: World, tab: OpenTab): Promise<void> {
  for (let edit = 0; edit < 20 && tab.app.place.isOpen; edit++) {
    const write = world.random.pick(WAYS_TO_WRITE)!;
    if (!tab.isBusy) await write(world, tab);
    await world.wait(world.random.below(150));
  }
}

/** With a backup, or with the same data again. Nobody tells those who are writing in other tabs. */
export async function replaceEverything(world: World, tab: OpenTab): Promise<void> {
  tab.handOver?.();
  for (const other of world.tabs) if (other !== tab) void keepWriting(world, other);
  const data = world.backup ?? (await exportEverything(world, tab));
  world.log('replaces all data with a backup', tab.name);
  await tab.app.replaceWorkspace(data);
}

export async function bringBack(world: World, tab: OpenTab): Promise<void> {
  tab.handOver?.();
  const kept = world.random.pick(tab.app.useKeptWorkspaces.getState().kept);
  if (!kept) return;
  world.log('brings back what was there before a backup', tab.name);
  await tab.app.bringBackWorkspace(kept.id);
}

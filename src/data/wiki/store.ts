import { create } from 'zustand';
import {
  nowIso,
  patch,
  revertWiki,
  startWikiTx,
  WIKI_TABLES,
  type DocBlock,
  type Id,
  type WikiChange,
  type WikiRecords,
  type WikiTx,
} from '@/domain';
import { getCachedDocument, saveDocument } from '../documents';
import { historyTurns, redo, takeTurn, undo, type UndoResult } from '../transactions';
import { inStore, readWiki, request } from './browser-store';

const EMPTY = Object.fromEntries(
  WIKI_TABLES.map((table) => [table, new Map()]),
) as unknown as WikiRecords;

/** Everything in the Wiki except for texts and drawings, which are stored like those of the other workspaces. */
export const useWiki = create<WikiRecords>()(() => EMPTY);

interface Step {
  id: number;
  label: string;
  changes: readonly WikiChange[];
  turn: number;
  text?: TextChange;
}
/** A text that was changed from outside of its editor. What is written there meanwhile stays. */
interface TextChange {
  documentId: Id;
  before: readonly DocBlock[];
  after: readonly DocBlock[];
}
const LIMIT = 200;
let undoSteps: readonly Step[] = [];
let redoSteps: readonly Step[] = [];
let changedAt = 0;
let nextId = 1;

let channel: BroadcastChannel | null = null;

function show(changes: readonly Pick<WikiChange, 'table' | 'id' | 'after'>[]): void {
  useWiki.setState((state) => {
    const next: Record<string, Map<Id, object>> = {};
    for (const { table, id, after } of changes) {
      next[table] ??= new Map<Id, object>(state[table]);
      if (after) next[table].set(id, after);
      else next[table].delete(id);
    }
    return next;
  });
}

function publish(changes: readonly WikiChange[]): void {
  if (changes.length === 0) return;
  show(changes);
  const news = changes.map(({ table, id, after }) => ({ table, id, after }));
  channel?.postMessage(news);
  inStore('readwrite', async (store) => {
    await Promise.all(
      news.map(({ table, id, after }) =>
        after
          ? request(store('wiki').put({ table, id, value: after }))
          : request(store('wiki').delete([table, id])),
      ),
    );
  }).catch((error: unknown) => console.error('The Wiki could not be stored', error));
}

/** Changes the Wiki. The label names the step for undo; null is for what nobody wants to undo. */
export function changeWiki<T>(label: string | null, edit: (tx: WikiTx) => T): T {
  const { tx, changes } = startWikiTx(useWiki.getState());
  const result = edit(tx);
  const done = changes();
  publish(done);
  if (label !== null && done.length > 0) remember({ label, changes: done });
  return result;
}

function remember(step: Omit<Step, 'id' | 'turn'>): void {
  changedAt = takeTurn();
  undoSteps = [...undoSteps, { ...step, id: nextId++, turn: changedAt }].slice(-LIMIT);
  redoSteps = [];
}

/** Changes a text from outside of its editor, such as in the outline, as a step of its own for undo. */
export function changeWikiText(
  label: string,
  documentId: Id,
  edit: (blocks: readonly DocBlock[]) => readonly DocBlock[],
): void {
  const before = getCachedDocument(documentId)?.blocks;
  if (!before) return;
  const after = edit(before);
  if (after === before) return;
  saveDocument(documentId, [...after], before);
  remember({ label, changes: [], text: { documentId, before, after } });
}

/** Takes a step back, and returns the one that leads to it again. */
function revert({ changes, text, ...step }: Step): Step & { isDone: boolean } {
  const back = revertWiki(useWiki.getState(), changes);
  publish(back);
  if (text) saveDocument(text.documentId, [...text.before], text.after);
  return {
    ...step,
    changes: back,
    ...(text && { text: { ...text, before: text.after, after: text.before } }),
    isDone: back.length > 0 || text !== undefined,
  };
}

/** Takes back the latest step, whether it was one of the Wiki or something else, such as a tag. */
export function undoWiki(): UndoResult | null {
  const step = undoSteps.at(-1);
  if (!step || step.turn < historyTurns().undo) return undo();
  undoSteps = undoSteps.slice(0, -1);
  const { isDone, ...opposite } = revert(step);
  redoSteps = [...redoSteps, { ...opposite, turn: takeTurn() }];
  return { label: step.label, done: isDone };
}

export function redoWiki(): UndoResult | null {
  const general = historyTurns();
  const step = redoSteps.at(-1);
  if (!step || step.turn < Math.max(general.redo, general.changedAt)) {
    return general.redo > changedAt ? redo() : null;
  }
  redoSteps = redoSteps.slice(0, -1);
  const { isDone, ...opposite } = revert(step);
  undoSteps = [...undoSteps, { ...opposite, turn: takeTurn() }];
  return { label: step.label, done: isDone };
}

/** For “Undo” in a message: takes back the latest step, even if others follow. */
export function undoWikiHandle(): (() => UndoResult | null) & { isPossible: () => boolean } {
  const id = undoSteps.at(-1)?.id;
  const find = () => undoSteps.find((step) => step.id === id);
  const undoStep = () => {
    const step = find();
    if (!step) return null;
    undoSteps = undoSteps.filter((other) => other !== step);
    return { label: step.label, done: revert(step).isDone };
  };
  return Object.assign(undoStep, { isPossible: () => find() !== undefined });
}

/** The article or template that a text or diagram belongs to. A box has a note, and its diagram an owner. */
export function homeOf(ownerId: Id): Id {
  const { boxNotes, diagrams } = useWiki.getState();
  const note = boxNotes.get(ownerId);
  return (note && diagrams.get(note.diagramId)?.ownerId) ?? ownerId;
}

/** Something was written or drawn. Moving, sorting and tags do not count. */
export function noteWritten(table: 'documents' | 'drawings', id: Id): void {
  const { articles, boxNotes, layers, diagrams } = useWiki.getState();
  const now = nowIso();
  const note = table === 'documents' && [...boxNotes.values()].find((one) => one.documentId === id);
  const layer = table === 'drawings' && [...layers.values()].find((one) => one.drawingId === id);
  const diagramId = (note && note.diagramId) || (layer && layer.diagramId);
  const articleId = diagramId
    ? diagrams.get(diagramId)?.ownerId
    : table === 'documents'
      ? [...articles.values()].find(({ documentId }) => documentId === id)?.id
      : undefined;
  if (!articleId || !articles.has(articleId)) return;
  changeWiki(null, (tx) => patch(tx, 'articles', articleId, { updatedAt: now }));
}

export async function startWiki(): Promise<void> {
  channel = new BroadcastChannel('haostudy-wiki-trial');
  channel.onmessage = ({ data }: MessageEvent<Parameters<typeof show>[0]>) => show(data);
  useWiki.setState(await readWiki());
}

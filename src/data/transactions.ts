import { create } from 'zustand';
import {
  hasEffect,
  isSame,
  isSameContent,
  referencedDrawingIds,
  type ChangeSet,
  type DocBlock,
  type DrawingContent,
  type EntityChange,
  type Id,
  type RichDocument,
  type Tx,
} from '@/domain';
import { pinContents } from './content-cache';
import { getCachedDocument, loadDocument, saveDocument } from './documents';
import { getCachedDrawing, saveDrawing } from './drawings';
import { createRecordingTx } from './entity-store';
import { publish } from './publish';
import { revert } from './revert';

const HISTORY_LIMIT = 200;
const MERGE_WINDOW = 1500;
let nextEntryId = 1;
/** Orders steps of different histories. The clock cannot: several happen within one millisecond. */
let lastTurn = 0;

interface HistoryEntry extends ChangeSet {
  id: number;
  label: string;
  mergeKey?: string;
  at: number;
  /** When it was done, extended, undone or redone, whichever was last. */
  turn: number;
  /** Texts and drawings that were changed together with the records. */
  contents: readonly ContentStep[];
}

/** A text that was changed from outside of its editor, which has a history of its own. */
interface TextStep {
  kind: 'text';
  id: Id;
  before: readonly DocBlock[];
  after: readonly DocBlock[];
  drawn: ReadonlyMap<Id, string | undefined>;
}
/** The text of something that was made in the same step. It stays stored when that is taken back, as that of everything in the trash. */
interface NewTextStep {
  kind: 'new text';
  id: Id;
  after: readonly DocBlock[];
  /** False once what it belongs to was taken back. */
  isThere: boolean;
}
interface DrawingStep {
  kind: 'drawing';
  id: Id;
  before: DrawingContent;
  after: DrawingContent;
}
type ContentStep = TextStep | NewTextStep | DrawingStep;

/** Changes texts and drawings in the same step as records. Nothing happens before the whole operation is done, or if it fails. */
export interface Contents {
  /** Only a text that is loaded. What is written into it meanwhile stays, also when this is taken back. */
  write: (documentId: Id, edit: (blocks: readonly DocBlock[]) => readonly DocBlock[]) => void;
  /** The text of something that is made in the same step, and has its id already. */
  addText: (document: Pick<RichDocument, 'id' | 'blocks'>) => void;
  /**
   * Only a drawing that is loaded, and that this tab has reserved. Whoever shows it on a canvas first hands over what was drawn, and the canvas gets this as it gets everything from
   * elsewhere. It can be taken back as long as nothing else was drawn since.
   */
  draw: (drawingId: Id, edit: (content: DrawingContent) => DrawingContent) => void;
}

interface Stacks {
  /** Newest last. */
  undo: readonly HistoryEntry[];
  redo: readonly HistoryEntry[];
  /** The turn of the latest new step. */
  changedAt: number;
  /** The step of the latest action, for "Undo" in its message. None if the action changed nothing. */
  latestId: number | null;
}

interface HistoryState {
  scopes: ReadonlyMap<string, Stacks>;
}

/** What taking a step back has to look at. */
const idsOfContent = (content: ContentStep): Id[] => [
  content.id,
  ...(content.kind === 'new text' ? referencedDrawingIds(content.after) : []),
];

const EMPTY: Stacks = { undo: [], redo: [], changedAt: 0, latestId: null };
const useHistoryStore = create<HistoryState>()(() => ({ scopes: new Map() }));

const stacksOf = (scope: string) => useHistoryStore.getState().scopes.get(scope) ?? EMPTY;

function setStacks(scope: string, patch: Partial<Stacks>) {
  const scopes = new Map(useHistoryStore.getState().scopes);
  const stacks = { ...stacksOf(scope), ...patch };
  scopes.set(scope, { ...stacks, undo: stacks.undo.slice(-HISTORY_LIMIT) });
  useHistoryStore.setState({ scopes });
  const entries = [...scopes.values()].flatMap(({ undo: done, redo: undone }) => [
    ...done,
    ...undone,
  ]);
  pinContents(new Set(entries.flatMap(({ contents }) => contents.flatMap(idsOfContent))));
}

export interface TransactOptions {
  /** Names the action in undo messages, for example "Delete concept". */
  label: string;
  /** The history it belongs to. Each board has its own, so that boards stay independent. */
  scope?: string;
  /** Consecutive transactions with the same key within a moment become one undo step. */
  mergeKey?: string;
  /** Set to false for bookkeeping that is not an action of its own. */
  undoable?: boolean;
  restoresDates?: ChangeSet['restoresDates'];
}

/** The general history, for everything that is not done on a board. */
export const APP_SCOPE = 'app';
export const boardScope = (boardId: Id): string => `board:${boardId}`;

/** Collects what is to become of texts and drawings. */
function stageContents(): Contents & { steps: () => ContentStep[] } {
  const steps = new Map<Id, ContentStep>();
  const missing = (id: Id) => new Error(`"${id}" is not loaded, so it cannot be changed`);
  return {
    steps: () => [...steps.values()],
    write(id, edit) {
      const staged = steps.get(id);
      if (staged?.kind === 'new text') {
        steps.set(id, { ...staged, after: edit(staged.after) });
        return;
      }
      const before = getCachedDocument(id)?.blocks;
      if (!before) throw missing(id);
      const now = staged?.kind === 'text' ? staged.after : before;
      const after = edit(now);
      if (after === now) return;
      steps.set(id, { kind: 'text', id, before, after, drawn: drawnAt(before, after) });
    },
    addText: ({ id, blocks }) =>
      void steps.set(id, { kind: 'new text', id, after: blocks, isThere: true }),
    draw(id, edit) {
      const staged = steps.get(id);
      const before = getCachedDrawing(id)?.content;
      if (!before) throw missing(id);
      const now = staged?.kind === 'drawing' ? staged.after : before;
      const after = edit(now);
      if (after !== now) steps.set(id, { kind: 'drawing', id, before, after });
    },
  };
}

function apply(step: ContentStep): void {
  if (step.kind === 'drawing') saveDrawing(step.id, step.after, basedOn(step.before));
  else if (step.kind === 'text') saveDocument(step.id, [...step.after], step.before);
  else saveDocument(step.id, [...step.after]);
}
const basedOn = (content: DrawingContent) => ({ basedOn: content, newFiles: [] });

/**
 * The way to change metadata, and texts and drawings together with it. Runs a domain operation atomically, updates the screen at once,
 * makes it undoable and queues it for saving. When the operation throws, nothing happens.
 */
export function transact<T>(
  options: TransactOptions,
  operation: (tx: Tx, contents: Contents) => T,
): T {
  const tx = createRecordingTx();
  const { steps, ...staged } = stageContents();
  const result = operation(tx, staged);
  const changes = tx.changes();
  const contents = steps();
  const { label, scope = APP_SCOPE, mergeKey, undoable = true, restoresDates } = options;
  // Arranging what is arranged already, for example. Undoing it could only say that it was kept.
  if (undoable && contents.length === 0 && !hasEffect({ changes, restoresDates })) {
    setStacks(scope, { latestId: null });
    return result;
  }
  // First what the records refer to.
  contents.forEach(apply);
  publish(changes);
  if (!undoable) return result;

  const { undo } = stacksOf(scope);
  const last = undo.at(-1);
  const at = Date.now();
  const turn = ++lastTurn;
  // Undo goes back step by step, so nothing may have happened in between, in no history.
  const isExtension =
    last &&
    mergeKey &&
    last.mergeKey === mergeKey &&
    last.turn === turn - 1 &&
    at - last.at < MERGE_WINDOW;
  const mergedContents = isExtension ? mergeContents(last.contents, contents) : null;
  const merged = mergedContents && mergeChanges(last!.changes, changes);
  const entry = merged
    ? { ...last!, changes: merged, contents: mergedContents, at, turn }
    : { id: nextEntryId++, label, changes, contents, mergeKey, restoresDates, at, turn };
  const earlier = merged ? undo.slice(0, -1) : undo;
  setStacks(scope, {
    // A step may end where it began, like a concept that was moved to the right and back.
    undo: hasEffect(entry) || contents.length > 0 ? [...earlier, entry] : earlier,
    redo: [],
    changedAt: turn,
    latestId: entry.id,
  });
  // Every page shows the general history, and there nobody can see what was done on a board since.
  if (scope !== APP_SCOPE) setStacks(APP_SCOPE, { redo: [] });
  return result;
}

/**
 * Changes a text from outside of its editor, such as a heading in the outline or a layer of a diagram. It is a step of the general history; null is for what the
 * user takes back in another way, such as in the editor of a note.
 */
export function changeText(
  label: string | null,
  documentId: Id,
  edit: (blocks: readonly DocBlock[]) => readonly DocBlock[],
): boolean {
  const before = getCachedDocument(documentId)?.blocks;
  const after = before && edit(before);
  if (!after || after === before) return false;
  transact({ label: label ?? '', undoable: label !== null }, (_, contents) =>
    contents.write(documentId, () => after),
  );
  return true;
}

/** When each drawing of a text was changed last. Compared, and not ordered, because the clock of the computer can jump. */
const drawnAt = (...texts: (readonly DocBlock[])[]): TextStep['drawn'] =>
  new Map(
    texts.flatMap(referencedDrawingIds).map((id) => [id, getCachedDrawing(id)?.updatedAt] as const),
  );

/** Whether taking this step back would take a drawing away in which something was drawn since. */
function removesDrawnSince({ before, after, drawn }: TextStep): boolean {
  const staying = new Set(referencedDrawingIds(before));
  return referencedDrawingIds(after).some((id) => {
    const known = drawn.get(id);
    return !staying.has(id) && known !== undefined && getCachedDrawing(id)?.updatedAt !== known;
  });
}

/** Whether somebody has drawn in it since it was made. When it is not known any more, it may be. */
function isDrawnOn(id: Id): boolean {
  const drawing = getCachedDrawing(id);
  return drawing === undefined || drawing.updatedAt !== drawing.createdAt;
}

/** Whether taking a step back would take away what somebody has written or drawn since. */
function isInTheWay(content: ContentStep): boolean {
  switch (content.kind) {
    // As with a board: whoever has drawn in a new layer does not want to lose that with the step before.
    case 'text':
      return removesDrawnSince(content);
    case 'new text': {
      const now = getCachedDocument(content.id);
      const isWritten = now !== undefined && !isSameContent(now.blocks, content.after);
      return content.isThere && (isWritten || referencedDrawingIds(content.after).some(isDrawnOn));
    }
    // It is only known as a whole.
    case 'drawing':
      return !isSame(getCachedDrawing(content.id)?.content, content.after);
  }
}

/** Returns whether something is different now. */
function takeBackContent(content: ContentStep): boolean {
  const { kind, id } = content;
  if (kind === 'new text') return false;
  if (kind === 'drawing') {
    saveDrawing(id, content.before, basedOn(content.after));
    return true;
  }
  const { before, after } = content;
  const now = getCachedDocument(id);
  if (now) {
    saveDocument(id, [...before], after);
    return getCachedDocument(id) !== now;
  }
  // It could not be kept. Without what is in it now, what was written since would be lost.
  void loadDocument(id).then(() => {
    if (getCachedDocument(id)) saveDocument(id, [...before], after);
  });
  return true;
}

function reversed(content: ContentStep): ContentStep {
  if (content.kind === 'new text') return { ...content, isThere: !content.isThere };
  if (content.kind === 'drawing') {
    return { ...content, before: content.after, after: content.before };
  }
  const { before, after } = content;
  return { ...content, before: after, after: before, drawn: drawnAt(before, after) };
}

/** Takes a step back, all of it or nothing, and returns the one that leads to it again. What was written since stays. */
function takeBack(entry: HistoryEntry): { opposite: HistoryEntry; done: boolean } {
  const { contents } = entry;
  const refused = { opposite: entry, done: false };
  if (contents.some(isInTheWay)) return refused;
  const changes = revert(entry);
  if (entry.changes.length > 0 && changes.length === 0) return refused;
  const opposite = {
    ...entry,
    changes,
    contents: contents.map(reversed),
    mergeKey: undefined,
  };
  const isDifferent = contents.map(takeBackContent).some(Boolean);
  publish(changes);
  return { opposite, done: changes.length > 0 || isDifferent };
}

/** Null when something else has changed one of the records in between, which is not to be undone. */
function mergeChanges(
  earlier: readonly EntityChange[],
  later: readonly EntityChange[],
): EntityChange[] | null {
  const merged = new Map(earlier.map((change) => [change.id, change]));
  for (const change of later) {
    const first = merged.get(change.id);
    if (first && first.after !== change.before) return null;
    merged.set(change.id, { ...change, before: (first ?? change).before } as EntityChange);
  }
  return [...merged.values()];
}

/** Only a drawing that goes on from where the step before has left it, such as with a note that is being written. Null for everything else. */
function mergeContents(
  earlier: readonly ContentStep[],
  later: readonly ContentStep[],
): readonly ContentStep[] | null {
  if (earlier.length + later.length === 0) return later;
  const [[first, ...more], [next, ...others]] = [earlier, later];
  const goesOn =
    first?.kind === 'drawing' &&
    next?.kind === 'drawing' &&
    first.id === next.id &&
    more.length + others.length === 0 &&
    isSame(first.after, next.before);
  return goesOn ? [{ ...next, before: first.before }] : null;
}

type Direction = 'undo' | 'redo';
type Scopes = string | readonly string[];

/**
 * The step that is next in any of these histories. There is none when it would remove what the page
 * shows (`openId`), or when something new was done after it was undone.
 */
function nextStep({ scopes }: HistoryState, names: Scopes, direction: Direction, openId?: Id) {
  const histories = [names].flat().map((scope) => ({ scope, ...(scopes.get(scope) ?? EMPTY) }));
  const [next] = histories
    .flatMap(({ scope, [direction]: entries }) =>
      entries.slice(-1).map((entry) => ({ scope, entry })),
    )
    .toSorted((a, b) => b.entry.turn - a.entry.turn);
  if (!next) return null;
  const { changes, turn } = next.entry;
  if (direction === 'redo' && histories.some(({ changedAt }) => changedAt > turn)) return null;
  return changes.some(({ id, before }) => !before && id === openId) ? null : next;
}

/** Moves the next entry from one stack to the other; the reversal itself is the opposite step. */
function step(direction: Direction, scopes: Scopes, openId?: Id): UndoResult | null {
  const next = nextStep(useHistoryStore.getState(), scopes, direction, openId);
  if (!next) return null;
  const { scope, entry } = next;
  const { opposite, done } = takeBack(entry);
  const other = direction === 'undo' ? 'redo' : 'undo';
  const stacks = stacksOf(scope);
  setStacks(scope, {
    [direction]: stacks[direction].slice(0, -1),
    ...(done && { [other]: [...stacks[other], { ...opposite, turn: ++lastTurn }] }),
  });
  return { label: entry.label, done };
}

export interface UndoResult {
  label: string;
  /** False: nothing was taken back, because it has been changed or used since. */
  done: boolean;
}

/**
 * Undoes the newest step of these histories. Returns null when there is nothing to undo, which
 * includes that the creation of `openId`, the board on the screen, comes next.
 */
export const undo = (scopes: Scopes = APP_SCOPE, openId?: Id): UndoResult | null =>
  step('undo', scopes, openId);
/** Redoes what was undone last, unless something new was done since in one of these histories. */
export const redo = (scopes: Scopes = APP_SCOPE, openId?: Id): UndoResult | null =>
  step('redo', scopes, openId);

interface UndoHandle {
  (): UndoResult | null;
  /** False once the action was undone in another way. */
  isPossible: () => boolean;
}

/** For "Undo" in a toast: reverses the latest action of the scope, even if others followed. */
export function undoHandle(scope: string = APP_SCOPE): UndoHandle {
  const id = stacksOf(scope).latestId;
  const find = () => stacksOf(scope).undo.find((candidate) => candidate.id === id);
  const undoStep = () => {
    const entry = find();
    if (!entry) return null;
    const { done } = takeBack(entry);
    if (done) {
      setStacks(scope, {
        undo: stacksOf(scope).undo.filter((candidate) => candidate !== entry),
      });
    }
    return { label: entry.label, done };
  };
  return Object.assign(undoStep, { isPossible: () => find() !== undefined });
}

/**
 * For steps that are not stored, like hiding a concept while exploring: their place among the steps
 * of the general history. 0 where there is no such step.
 */
export const takeTurn = (): number => ++lastTurn;
export function historyTurns(
  scopes: Scopes = APP_SCOPE,
  openId?: Id,
): { undo: number; redo: number; changedAt: number } {
  const turnOf = (direction: Direction) =>
    nextStep(useHistoryStore.getState(), scopes, direction, openId)?.entry.turn ?? 0;
  const changedAt = Math.max(...[scopes].flat().map((scope) => stacksOf(scope).changedAt));
  return { undo: turnOf('undo'), redo: turnOf('redo'), changedAt };
}

/** What `undo` and `redo` with the same arguments would do. */
export function useHistory(
  scopes: Scopes,
  openId?: Id,
): { undoLabel: string | null; redoLabel: string | null } {
  const labelOf = (direction: Direction) => (state: HistoryState) =>
    nextStep(state, scopes, direction, openId)?.entry.label ?? null;
  return {
    undoLabel: useHistoryStore(labelOf('undo')),
    redoLabel: useHistoryStore(labelOf('redo')),
  };
}

/** Text editors have an undo history of their own. They start anew when this changes. */
export const useHistoryEpoch = create<{ epoch: number }>()(() => ({ epoch: 0 }));

export function clearHistory(): void {
  useHistoryStore.setState({ scopes: new Map() });
  pinContents(new Set());
  useHistoryEpoch.setState(({ epoch }) => ({ epoch: epoch + 1 }));
}

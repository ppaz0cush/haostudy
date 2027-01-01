import { create } from 'zustand';
import {
  findPlaces,
  hasEffect,
  isSame,
  isSameContent,
  pageLeads,
  referencedDrawingIds,
  type ChangeSet,
  type DocBlock,
  type DrawingContent,
  type Concept,
  type EntityChange,
  type Id,
  type NumberedName,
  type RichDocument,
  type Tx,
  withFittingColumns,
} from '@/domain';
import { pinContents } from './content-cache';
import { getCachedDocument, loadDocument, saveDocument } from './documents';
import { getCachedDrawing, saveDrawing } from './drawings';
import { createRecordingTx, useEntities } from './entity-store';
import { presentLeads } from './leads';
import { tellNumbered } from './numbered-names';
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
  isPossible?: (() => boolean) | undefined;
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

interface History {
  /** Newest last. */
  undo: readonly HistoryEntry[];
  redo: readonly HistoryEntry[];
  /** The turn of the latest new step. */
  changedAt: number;
  /** The step of the latest action, for "Undo" in its message. None if the action changed nothing. */
  latestId: number | null;
}

/** What taking a step back has to look at. */
const idsOfContent = (content: ContentStep): Id[] => [
  content.id,
  ...(content.kind === 'new text' ? referencedDrawingIds(content.after) : []),
];

const EMPTY: History = { undo: [], redo: [], changedAt: 0, latestId: null };
const useHistoryStore = create<History>()(() => EMPTY);

function setHistory(patch: Partial<History>) {
  const next = { ...useHistoryStore.getState(), ...patch };
  const undoable = next.undo.slice(-HISTORY_LIMIT);
  useHistoryStore.setState({ ...next, undo: undoable });
  const entries = [...undoable, ...next.redo];
  pinContents(new Set(entries.flatMap(({ contents }) => contents.flatMap(idsOfContent))));
}

/**
 * Another concept has taken a name, so the one that was called like that here got a number, or lost one of its other names. The steps know it like this from now on. Otherwise it would look as
 * if somebody had worked on it since, and they could not be taken back.
 */
export function renameInHistory(numbered: readonly NumberedName[]): void {
  const names = Map.groupBy(numbered, ({ id }) => id);
  const renamed = (concept: Concept | undefined) =>
    concept && (names.get(concept.id) ?? []).reduce(withoutName, concept);
  const inEntry = (entry: HistoryEntry): HistoryEntry => ({
    ...entry,
    changes: entry.changes.map((change) =>
      change.collection === 'concepts'
        ? { ...change, before: renamed(change.before), after: renamed(change.after) }
        : change,
    ),
  });
  const { undo, redo } = useHistoryStore.getState();
  if (names.size > 0) setHistory({ undo: undo.map(inEntry), redo: redo.map(inEntry) });
}

const withoutName = (concept: Concept, { wanted, title, isOther }: NumberedName): Concept =>
  isOther
    ? { ...concept, otherNames: concept.otherNames.filter((name) => name !== wanted) }
    : concept.title === wanted
      ? { ...concept, title }
      : concept;

export interface TransactOptions {
  /** Names the action in undo messages, for example "Delete concept". */
  label: string;
  /** Consecutive transactions with the same key within a moment become one undo step. */
  mergeKey?: string;
  /** Set to false for bookkeeping that is not an action of its own. */
  undoable?: boolean;
  /** Asked before it is taken back or done again. For a step that only makes sense together with something else, such as a node on a canvas that points to what was made. */
  isPossible?: () => boolean;
  restoresDates?: ChangeSet['restoresDates'];
  bringsBack?: ChangeSet['bringsBack'];
}

/** Collects what is to become of texts and drawings. */
function stageContents(): Contents & { steps: () => ContentStep[] } {
  const steps = new Map<Id, ContentStep>();
  const missing = (id: Id) => new Error(`"${id}" is not loaded, so it cannot be changed`);
  return {
    steps: () => [...steps.values()],
    write(id, edit) {
      const staged = steps.get(id);
      if (staged?.kind === 'new text') {
        steps.set(id, { ...staged, after: withFittingColumns(edit(staged.after)) });
        return;
      }
      const before = getCachedDocument(id)?.blocks;
      if (!before) throw missing(id);
      const now = staged?.kind === 'text' ? staged.after : before;
      const edited = edit(now);
      if (edited === now) return;
      const after = withFittingColumns(edited);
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

function apply(content: ContentStep): void {
  const { kind, id } = content;
  if (kind === 'drawing') saveDrawing(id, content.after, basedOn(content.before));
  else if (kind === 'text') saveDocument(id, [...content.after], content.before);
  else saveDocument(id, [...content.after]);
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
  const { label, mergeKey, undoable = true, isPossible, restoresDates, bringsBack } = options;
  // Arranging what is arranged already, for example. Undoing it could only say that it was kept.
  if (undoable && contents.length === 0 && !hasEffect({ changes, restoresDates })) {
    setHistory({ latestId: null });
    return result;
  }
  // First what the records refer to.
  contents.forEach(apply);
  publish(changes);
  tellNumbered(tx.numbered);
  if (!undoable) return result;

  const { undo: done } = useHistoryStore.getState();
  const last = done.at(-1);
  const at = Date.now();
  const turn = ++lastTurn;
  // Undo goes back step by step, so nothing may have happened in between.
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
    : {
        id: nextEntryId++,
        label,
        changes,
        contents,
        mergeKey,
        isPossible,
        restoresDates,
        bringsBack,
        at,
        turn,
      };
  const earlier = merged ? done.slice(0, -1) : done;
  setHistory({
    // A step may end where it began, like a concept that was moved to the right and back.
    undo: hasEffect(entry) || contents.length > 0 ? [...earlier, entry] : earlier,
    redo: [],
    changedAt: turn,
    latestId: entry.id,
  });
  return result;
}

/**
 * Changes a text from outside of its editor, such as a heading in the outline. It is a step like all others; null is for what the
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
    // Whoever has drawn in a new drawing does not want to lose that with the step before.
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

/**
 * Whether a link or a node leads to a concept that this step has made. Without it, they would lead nowhere. What the step has written itself goes together with it, and a canvas
 * looks after its own nodes (`isPossible`).
 */
function isLedTo({ changes, contents, isPossible, bringsBack }: HistoryEntry): boolean {
  if (isPossible || bringsBack) return false;
  const made = new Set(
    changes.flatMap(({ collection, id, before }) =>
      collection === 'concepts' && !before ? id : [],
    ),
  );
  if (made.size === 0) return false;
  const { texts, drawings } = presentLeads();
  for (const { id } of contents) {
    texts.delete(id);
    drawings.delete(id);
  }
  const others = [...useEntities.getState().concepts.values()].filter(({ id }) => !made.has(id));
  const places = findPlaces(pageLeads(others, texts, drawings));
  return [...made].some((id) => places.has(id));
}

/** Takes a step back, all of it or nothing, and returns the one that leads to it again. What was written since stays. */
function takeBack(entry: HistoryEntry): { opposite: HistoryEntry; done: boolean } {
  const { contents } = entry;
  const refused = { opposite: entry, done: false };
  if (entry.isPossible?.() === false || contents.some(isInTheWay) || isLedTo(entry)) return refused;
  const { changes, numbered } = revert(entry);
  if (entry.changes.length > 0 && changes.length === 0) return refused;
  const opposite = {
    ...entry,
    changes,
    contents: contents.map(reversed),
    bringsBack: !entry.bringsBack,
    mergeKey: undefined,
  };
  const isDifferent = contents.map(takeBackContent).some(Boolean);
  publish(changes);
  renameInHistory(numbered);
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

/** The step that is next. There is none to redo when something new was done after it was undone. */
function nextStep(history: History, direction: Direction): HistoryEntry | null {
  const next = history[direction].at(-1);
  return !next || (direction === 'redo' && history.changedAt > next.turn) ? null : next;
}

/** Moves the next entry from one stack to the other; the reversal itself is the opposite step. */
function step(direction: Direction): UndoResult | null {
  const entry = nextStep(useHistoryStore.getState(), direction);
  if (!entry) return null;
  const { opposite, done } = takeBack(entry);
  const other = direction === 'undo' ? 'redo' : 'undo';
  const history = useHistoryStore.getState();
  setHistory({
    [direction]: history[direction].slice(0, -1),
    ...(done && { [other]: [...history[other], { ...opposite, turn: ++lastTurn }] }),
  });
  return { label: entry.label, done };
}

export interface UndoResult {
  label: string;
  /** False: nothing was taken back, because it has been changed or used since. */
  done: boolean;
}

/** Undoes the newest step. Returns null when there is nothing to undo. */
export const undo = (): UndoResult | null => step('undo');
/** Redoes what was undone last, unless something new was done since. */
export const redo = (): UndoResult | null => step('redo');

interface UndoHandle {
  (): UndoResult | null;
  /** False once the action was undone in another way. */
  isPossible: () => boolean;
}

/** For "Undo" in a toast: reverses the latest action, even if others followed. */
export function undoHandle(): UndoHandle {
  const { latestId: id } = useHistoryStore.getState();
  const find = () => useHistoryStore.getState().undo.find((candidate) => candidate.id === id);
  const undoStep = () => {
    const entry = find();
    if (!entry) return null;
    const { done } = takeBack(entry);
    if (done) {
      const { undo: others } = useHistoryStore.getState();
      setHistory({ undo: others.filter((candidate) => candidate.id !== entry.id) });
    }
    return { label: entry.label, done };
  };
  return Object.assign(undoStep, { isPossible: () => find() !== undefined });
}

/**
 * For steps that are not stored, like hiding a concept while exploring: their place among the steps
 * of this history. 0 where there is no such step.
 */
export const takeTurn = (): number => ++lastTurn;
export function historyTurns(): { undo: number; redo: number; changedAt: number } {
  const history = useHistoryStore.getState();
  const turnOf = (direction: Direction) => nextStep(history, direction)?.turn ?? 0;
  return { undo: turnOf('undo'), redo: turnOf('redo'), changedAt: history.changedAt };
}

/** Text editors have an undo history of their own. They start anew when this changes. */
export const useHistoryEpoch = create<{ epoch: number }>()(() => ({ epoch: 0 }));

export function clearHistory(): void {
  useHistoryStore.setState(EMPTY);
  pinContents(new Set());
  useHistoryEpoch.setState(({ epoch }) => ({ epoch: epoch + 1 }));
}

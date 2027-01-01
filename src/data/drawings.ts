import {
  createId,
  isSame,
  joinDrawings,
  nowIso,
  type Attachment,
  type Drawing,
  type DrawingContent,
  type DrawingPreview,
  type Id,
} from '@/domain';
import { createAttachment } from './attachments';
import { createContentCache, type ContentEntry } from './content-cache';
import { fingerprint } from './merge';
import { getGateway, persistence, type QueuedChange } from './persistence';
import { readAttachment } from './read-content';

const cache = createContentCache('drawings');

export const useDrawing: (id: Id | null) => ContentEntry<Drawing> = cache.use;
export const useDrawings: (ids: readonly Id[]) => ContentEntry<Drawing>[] = cache.useAll;
export const receiveDrawing = cache.receive;
export const isDrawingKnown = cache.isKnown;
export const getCachedDrawing = cache.get;
export const retryDrawing = (id: Id): void => void cache.load(id);

/** Whether the picture shows the drawing as it is now. */
export const hasCurrentPreview = ({ preview, content }: Drawing): boolean =>
  preview?.contentKey === fingerprint(content);

/** A drawing and its files are always queued together, so that none is stored without the other. */
function store(
  drawing: Drawing,
  base: Drawing | undefined,
  files: readonly QueuedChange[] = [],
  keepsVersion?: boolean,
): void {
  const { id } = drawing;
  cache.put(id, drawing);
  persistence.enqueue([...files, { table: 'drawings', id, value: drawing, base, keepsVersion }]);
}

const addFile = (value: Attachment): QueuedChange => ({
  table: 'attachments',
  id: value.id,
  value,
});

function create(
  content: DrawingContent,
  preview: DrawingPreview | null,
  files: readonly QueuedChange[],
): Id {
  const id = createId('drw');
  const now = nowIso();
  const drawing = { id, content, preview, conflicts: [], createdAt: now, updatedAt: now };
  store(drawing, undefined, files);
  return id;
}

/** Store the returned id in a document only now, so that it never points at nothing. */
export const createDrawing = (content: DrawingContent): Id => create(content, null, []);

/**
 * Gives a board that has lost its drawing an empty one in its place, so that it stays what it is. That happens when undo
 * brings it back after the trash was emptied.
 */
export function replaceLostDrawing(id: Id, content: DrawingContent): void {
  const now = nowIso();
  store({ id, content, preview: null, conflicts: [], createdAt: now, updatedAt: now }, undefined);
}

/**
 * Updates the drawing at once and queues it for saving. `basedOn` is the content that was edited:
 * when the drawing has got another one meanwhile, both are joined, or that one is kept as a conflict.
 */
export function saveDrawing(
  id: Id,
  content: DrawingContent,
  { basedOn, newFiles }: { basedOn: DrawingContent; newFiles: readonly Attachment[] },
): void {
  const current = cache.get(id);
  if (!current) throw new Error('The drawing is not loaded');
  if (isSame(current.content, content)) return;
  const isLatest = isSame(current.content, basedOn);
  const joined = isLatest ? content : joinDrawings(basedOn, content, current.content);
  const next = joined
    ? { content: joined }
    : { content, conflicts: [...current.conflicts, current.content] };
  store({ ...current, ...next, updatedAt: nowIso() }, current, newFiles.map(addFile));
}

/**
 * Puts an earlier content back. The present one becomes a version, even if it was drawn a moment ago. Only for a
 * drawing that is reserved, because nobody may be drawing in it.
 */
export function restoreDrawing(id: Id, content: DrawingContent): void {
  const current = cache.get(id);
  if (!current) throw new Error('The drawing is not loaded');
  if (isSame(current.content, content)) return;
  store({ ...current, content, updatedAt: nowIso() }, current, [], true);
}

/** Replaces the picture of a drawing and deletes the one before. */
export function saveDrawingPreview(
  id: Id,
  content: DrawingContent,
  picture: { svg: string; width: number; height: number },
): void {
  const current = cache.get(id);
  // The picture took a moment to make, and the drawing may have changed since.
  if (!current || !isSame(current.content, content)) return;
  const file = createAttachment(new Blob([picture.svg], { type: 'image/svg+xml' }), 'drawing.svg');
  const preview = {
    attachmentId: file.id,
    width: picture.width,
    height: picture.height,
    contentKey: fingerprint(content),
  };
  store({ ...current, preview }, current, [
    { ...addFile(file), isDerived: true },
    ...(current.preview
      ? [{ table: 'attachments' as const, id: current.preview.attachmentId, value: null }]
      : []),
  ]);
}

/** Exchanges the drawing with a version from elsewhere. Nothing is lost by looking at it. */
export function switchDrawingVersion(id: Id): void {
  const current = cache.get(id);
  const [other, ...rest] = current?.conflicts ?? [];
  if (!current || !other) return;
  const updated = { content: other, conflicts: [current.content, ...rest], updatedAt: nowIso() };
  store({ ...current, ...updated }, current);
}

/** Takes the version itself, since others may have arrived while the user was asked. */
export function deleteDrawingVersion(id: Id, version: DrawingContent): void {
  const current = cache.get(id);
  if (!current) return;
  const conflicts = current.conflicts.filter((conflict) => !isSame(conflict, version));
  store({ ...current, conflicts, updatedAt: nowIso() }, current);
}

/**
 * Creates an independent copy. Files are shared because they never change, except for the
 * picture, which is deleted as soon as its drawing gets a new one.
 */
export async function copyDrawing(
  id: Id,
  change: (content: DrawingContent) => DrawingContent = (content) => content,
): Promise<Id> {
  const source = await readNewestDrawing(id);
  if (!source) throw new Error('This drawing is no longer stored');
  const { preview } = source;
  const content = change(source.content);
  const picture =
    preview && hasCurrentPreview(source)
      ? await readAttachment(preview.attachmentId).catch(() => null)
      : null;
  if (!preview || !picture) return create(content, null, []);
  const file = createAttachment(picture, 'drawing.svg');
  return create(content, { ...preview, attachmentId: file.id, contentKey: fingerprint(content) }, [
    { ...addFile(file), isDerived: true },
  ]);
}

const readNewestDrawing = async (id: Id): Promise<Drawing | undefined> =>
  (persistence.get('drawings', id)?.value as Drawing | null | undefined) ??
  (await getGateway().getContent('drawings', id));

/** The drawings that this tab has or is asking for. Several parts of it may use one together. */
const reserved = new Map<Id, { users: number; unlock: Promise<(() => void) | null> }>();
/** The browser needs a moment to give back a lock. */
const returning = new Map<Id, Promise<unknown>>();

/**
 * Reserves a drawing for this tab and loads its newest version; what another tab saved last may
 * not have been announced yet. Returns null when another tab has it. The returned function gives
 * it back once everything is saved.
 *
 * Whoever wants to draw does not wait for the server when the drawing is here already (`isUrgent`), and can do so without a
 * connection. Something newer replaces it a moment later. If something was drawn until then, both versions stay, as always.
 */
export async function reserveDrawing(
  id: Id,
  { isUrgent = false } = {},
): Promise<(() => void) | null> {
  const lock = reserved.get(id) ?? { users: 0, unlock: requestLock(id) };
  reserved.set(id, lock);
  lock.users++;
  const leave = (unlock: (() => void) | null) => {
    if (--lock.users > 0) return;
    reserved.delete(id);
    unlock?.();
  };
  const unlock = await lock.unlock;
  if (!unlock) {
    leave(null);
    return null;
  }
  const release = async () => {
    while (persistence.get('drawings', id) && !persistence.isRefused('drawings', id)) {
      if (!(await persistence.flush())) await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    leave(unlock);
  };
  try {
    if (isUrgent && cache.get(id)) loadNewest(id).catch(console.warn);
    else await loadNewest(id);
  } catch (error) {
    void release();
    throw error;
  }
  let isReleased = false;
  return () => {
    if (!isReleased) void release();
    isReleased = true;
  };
}

async function loadNewest(id: Id): Promise<void> {
  const before = cache.get(id);
  const newest = await readNewestDrawing(id);
  const shown = cache.get(id);
  if (!shown) await cache.load(id);
  // Something that has arrived in the meantime is newer than this answer.
  else if (shown === before && newest && !isSame(newest, shown)) cache.receive(id, newest);
}

async function requestLock(id: Id): Promise<(() => void) | null> {
  await returning.get(id);
  return new Promise((resolve, reject) => {
    const options = { ifAvailable: true };
    const request = navigator.locks
      .request(`haostudy-drawing:${id}`, options, async (granted) => {
        if (granted) await new Promise<void>((unlock) => resolve(unlock));
        else resolve(null);
      })
      .catch(reject)
      .finally(() => returning.delete(id));
    returning.set(id, request);
  });
}

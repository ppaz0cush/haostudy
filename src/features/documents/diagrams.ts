import { changeWiki, copyDrawing, copyText, saveDocument, useWiki } from '@/data';
import {
  addBoxNote,
  addDiagram,
  addLayer,
  articleTitle,
  createId,
  diagramIdsIn,
  diagramsOf,
  freeName,
  layersOf,
  nowIso,
  patch,
  withDiagrams,
  withNoteLinks,
  type BoxNote,
  type Diagram,
  type DocBlock,
  type Id,
} from '@/domain';
import { createEmptyDrawing } from '@/features/drawings';

const nameIn = (ownerId: Id, name: string): string =>
  freeName(
    name,
    diagramsOf(useWiki.getState().diagrams.values(), ownerId).map((other) => other.name),
  );

const ownerTypeOf = (ownerId: Id): Diagram['ownerType'] =>
  useWiki.getState().articles.has(ownerId) ? 'article' : 'template';

/** Adds a diagram with one empty layer to an article or template. It is called like the section that it is made for. */
export function createDiagram(ownerId: Id, name?: string): Diagram {
  const article = useWiki.getState().articles.get(ownerId);
  const drawingId = createEmptyDrawing();
  return changeWiki('Add diagram', (tx) =>
    addDiagram(tx, {
      now: nowIso(),
      ownerType: ownerTypeOf(ownerId),
      ownerId,
      name: nameIn(ownerId, name ?? (article?.title.trim() ? articleTitle(article) : 'Diagram')),
      drawingId,
    }),
  );
}

/** A note of its own for a diagram, with the same title and text. */
async function copyNote(id: Id, diagramId: Id, copyId: Id, sourceId?: Id): Promise<void> {
  const note = useWiki.getState().boxNotes.get(id);
  if (!note) return;
  let documentId: Id | null = null;
  if (note.documentId) {
    const blocks = await copyText(note.documentId);
    documentId = createId('doc');
    // One that shows its own diagram shows the copy. Otherwise each look at it would make another one.
    saveDocument(
      documentId,
      sourceId ? withDiagrams(blocks, new Map([[sourceId, diagramId]])) : blocks,
    );
  }
  changeWiki(null, (tx) =>
    addBoxNote(tx, { now: nowIso(), id: copyId, diagramId, title: note.title, documentId }),
  );
}

/** Remembers which note replaces which. The same one is copied once, however many boxes lead to it. */
function noteCopies() {
  const copies = new Map<Id, Id>();
  return {
    rename: (id: Id): Id => {
      if (!useWiki.getState().boxNotes.has(id)) return id;
      const copy = copies.get(id) ?? createId('not');
      copies.set(id, copy);
      return copy;
    },
    store: async (diagramId: Id, sourceId?: Id) => {
      for (const [id, copy] of copies) await copyNote(id, diagramId, copy, sourceId);
    },
  };
}

/** For pasted boxes: gives them notes of their own in another diagram. */
export async function copyNotes(ids: readonly Id[], diagramId: Id): Promise<ReadonlyMap<Id, Id>> {
  const copies = noteCopies();
  const renamed = new Map(ids.map((id) => [id, copies.rename(id)]));
  await copies.store(diagramId);
  return renamed;
}

const underway = new Map<string, Promise<Id>>();
/** Several blocks that arrive together and show one diagram get one copy. */
const TOGETHER = 1_000;

/** A diagram belongs to one article or template. Another one gets a copy, with all layers and notes. */
export function copyDiagram(id: Id, ownerId: Id): Promise<Id> {
  const key = `${id} ${ownerId}`;
  const known = underway.get(key);
  if (known) return known;
  const copying = copyNow(id, ownerId).finally(() =>
    setTimeout(() => underway.delete(key), TOGETHER),
  );
  underway.set(key, copying);
  return copying;
}

/** Gives the owner of these blocks diagrams of its own. */
export async function withOwnDiagrams(
  blocks: readonly DocBlock[],
  ownerId: Id,
): Promise<readonly DocBlock[]> {
  const copies = new Map<Id, Id>();
  for (const id of diagramIdsIn(blocks)) {
    if (useWiki.getState().diagrams.has(id)) copies.set(id, await copyDiagram(id, ownerId));
  }
  return copies.size > 0 ? withDiagrams(blocks, copies) : blocks;
}

async function copyNow(id: Id, ownerId: Id): Promise<Id> {
  const { diagrams, layers, boxNotes } = useWiki.getState();
  const source = diagrams.get(id);
  if (!source) throw new Error('This diagram no longer exists');
  const notes = noteCopies();
  const drawings: { name: string; drawingId: Id }[] = [];
  for (const { name, drawingId } of layersOf(layers.values(), id)) {
    const copyId = await copyDrawing(drawingId, (content) => ({
      ...content,
      scene: withNoteLinks(content.scene, notes.rename),
    }));
    drawings.push({ name, drawingId: copyId });
  }
  // Also those whose box was deleted.
  for (const note of boxNotes.values()) if (note.diagramId === id) notes.rename(note.id);
  const [first, ...others] = drawings;
  if (!first) throw new Error('This diagram has no layers');
  const copy = changeWiki(null, (tx) => {
    const now = nowIso();
    const diagram = addDiagram(tx, {
      now,
      ownerType: ownerTypeOf(ownerId),
      ownerId,
      name: nameIn(ownerId, source.name),
      drawingId: first.drawingId,
    });
    const [layer] = layersOf(tx.list('layers'), diagram.id);
    if (layer) patch(tx, 'layers', layer.id, { name: first.name });
    for (const other of others) addLayer(tx, { now, diagramId: diagram.id, ...other });
    return diagram;
  });
  await notes.store(copy.id, id);
  return copy.id;
}

/** The words of the box are the first title of its note. */
export const createBoxNote = (diagramId: Id, title: string): BoxNote =>
  changeWiki('Add note', (tx) =>
    addBoxNote(tx, { now: nowIso(), diagramId, title, documentId: null }),
  );

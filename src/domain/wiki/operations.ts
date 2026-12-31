import type { Id, IsoDateTime } from '../entities/common';
import { createId } from '../ids';
import { lastPlace, moveBy } from '../operations/ordering';
import type { Article, BoxNote, Diagram, DiagramLayer, WikiTable, WikiTables } from './records';
import type { WikiTx } from './transaction';

type Now = { now: IsoDateTime };

/** Changes fields without counting as writing in it. */
export function patch<K extends WikiTable>(
  tx: WikiTx,
  table: K,
  id: Id,
  fields: Partial<WikiTables[K]>,
): void {
  const record = tx.get(table, id);
  if (record) tx.put(table, { ...record, ...fields });
}

export function addArticle(
  tx: WikiTx,
  {
    now,
    title = '',
    topicIds = [],
    subpageIds = [],
    isTemplate = false,
  }: Now & Partial<Pick<Article, 'title' | 'topicIds' | 'subpageIds' | 'isTemplate'>>,
): Article {
  const article: Article = {
    id: createId('art'),
    title,
    documentId: null,
    ...(isTemplate && { isTemplate }),
    topicIds,
    subpageIds,
    order: lastPlace(tx.list('articles')),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('articles', article);
  return article;
}

/** With its diagrams. */
export function deleteArticle(tx: WikiTx, id: Id): void {
  for (const diagram of tx.list('diagrams')) {
    if (diagram.ownerId === id) deleteDiagram(tx, diagram.id);
  }
  tx.remove('articles', id);
}

/** Puts articles on pages, or takes them off. */
export function putArticlesOn(
  tx: WikiTx,
  ids: readonly Id[],
  { add = [], remove = [] }: { add?: readonly Id[]; remove?: readonly Id[] },
): void {
  for (const id of ids) {
    const before = tx.get('articles', id)?.subpageIds ?? [];
    const subpageIds = [...new Set([...before, ...add])].filter((page) => !remove.includes(page));
    if (subpageIds.join() !== before.join()) patch(tx, 'articles', id, { subpageIds });
  }
}

export const layersOf = (layers: Iterable<DiagramLayer>, diagramId: Id): DiagramLayer[] =>
  [...layers]
    .filter((layer) => layer.diagramId === diagramId)
    .toSorted((a, b) => a.order - b.order);

export const diagramsOf = (diagrams: Iterable<Diagram>, ownerId: Id): Diagram[] =>
  [...diagrams]
    .filter((diagram) => diagram.ownerId === ownerId)
    .toSorted((a, b) => a.order - b.order);

/** A diagram begins with one layer, which shows the drawing with this id. */
export function addDiagram(
  tx: WikiTx,
  {
    now,
    drawingId,
    ...rest
  }: Now & Pick<Diagram, 'ownerType' | 'ownerId' | 'name'> & { drawingId: Id },
): Diagram {
  const order = lastPlace(diagramsOf(tx.list('diagrams'), rest.ownerId));
  const diagram = { id: createId('dgm'), ...rest, order, createdAt: now, updatedAt: now };
  tx.put('diagrams', diagram);
  addLayer(tx, { now, diagramId: diagram.id, drawingId, name: 'Overview' });
  return diagram;
}

export function deleteDiagram(tx: WikiTx, id: Id): void {
  for (const table of ['layers', 'boxNotes'] as const) {
    for (const record of tx.list(table)) if (record.diagramId === id) tx.remove(table, record.id);
  }
  tx.remove('diagrams', id);
}

/** At the end, or right behind another one. */
export function addLayer(
  tx: WikiTx,
  {
    now,
    behindId,
    ...rest
  }: Now & Pick<DiagramLayer, 'diagramId' | 'drawingId' | 'name'> & { behindId?: Id },
): DiagramLayer {
  const others = layersOf(tx.list('layers'), rest.diagramId);
  const layer = {
    id: createId('lay'),
    ...rest,
    order: lastPlace(others),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('layers', layer);
  if (behindId) {
    const ids = others.map(({ id }) => id);
    ids.splice(ids.indexOf(behindId) + 1, 0, layer.id);
    ids.forEach((id, order) => patch(tx, 'layers', id, { order }));
  }
  return tx.get('layers', layer.id)!;
}

/** To the left (negative) or right. */
export function moveLayer(tx: WikiTx, id: Id, by: number): void {
  const layer = tx.get('layers', id);
  if (!layer) return;
  const ids = layersOf(tx.list('layers'), layer.diagramId).map((other) => other.id);
  const target = ids.indexOf(id) + by;
  if (target < 0 || target >= ids.length) return;
  moveBy(ids, id, by).forEach((other, order) => patch(tx, 'layers', other, { order }));
}

/** A diagram always has a layer. Returns false for the last one. */
export function deleteLayer(tx: WikiTx, id: Id): boolean {
  const layer = tx.get('layers', id);
  if (!layer || layersOf(tx.list('layers'), layer.diagramId).length < 2) return false;
  tx.remove('layers', id);
  return true;
}

export function addBoxNote(
  tx: WikiTx,
  {
    now,
    id = createId('not'),
    ...rest
  }: Now & Pick<BoxNote, 'diagramId' | 'title' | 'documentId'> & { id?: Id },
): BoxNote {
  const note = { id, ...rest, createdAt: now, updatedAt: now };
  tx.put('boxNotes', note);
  return note;
}

export const deleteBoxNote = (tx: WikiTx, id: Id): void => tx.remove('boxNotes', id);

/** The names of copies and new parts: “Diagram 2” when there is a “Diagram” already. */
export function freeName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name;
  const base = name.replace(/ \d+$/, '');
  let number = 2;
  while (taken.includes(`${base} ${number}`)) number++;
  return `${base} ${number}`;
}

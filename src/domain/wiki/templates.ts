import type { Id, IsoDateTime } from '../entities/common';
import { createId } from '../ids';
import type { Article, BoxNote, Diagram, DiagramLayer, WikiRecords } from './records';
import type { WikiTx } from './transaction';

/** The templates in the order of the user. */
export const articleTemplates = (articles: ReadonlyMap<Id, Article>): readonly Article[] =>
  [...articles.values()]
    .filter(({ isTemplate }) => isTemplate)
    .toSorted((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));

/** What the user has written, for wherever he looks for something. */
export const withoutTemplates = (articles: ReadonlyMap<Id, Article>): ReadonlyMap<Id, Article> =>
  new Map([...articles].filter(([, { isTemplate }]) => !isTemplate));

/** A whole article that is going to be copied, and what everything in it is called in the copy. */
export interface ArticleCopy {
  article: Article;
  diagrams: readonly Diagram[];
  layers: readonly DiagramLayer[];
  boxNotes: readonly BoxNote[];
  /** Grows with the texts and drawings, which are copied one after the other. */
  ids: Map<Id, Id>;
}

export function planArticleCopy(
  records: WikiRecords,
  article: Article,
  { withDiagrams }: { withDiagrams: boolean },
): ArticleCopy {
  const diagrams = [...records.diagrams.values()].filter(
    ({ ownerId }) => withDiagrams && ownerId === article.id,
  );
  const shown = new Set(diagrams.map(({ id }) => id));
  const layers = [...records.layers.values()].filter(({ diagramId }) => shown.has(diagramId));
  const boxNotes = [...records.boxNotes.values()].filter(({ diagramId }) => shown.has(diagramId));
  const ids = new Map<Id, Id>();
  ids.set(article.id, createId('art'));
  diagrams.forEach(({ id }) => ids.set(id, createId('dgm')));
  layers.forEach(({ id }) => ids.set(id, createId('lay')));
  boxNotes.forEach(({ id }) => ids.set(id, createId('not')));
  for (const { documentId } of [article, ...boxNotes]) {
    if (documentId) ids.set(documentId, createId('doc'));
  }
  return { article, diagrams, layers, boxNotes, ids };
}

/** Adds the copy. `changes` says what is different about the article itself. */
export function addArticleCopy(
  tx: WikiTx,
  { article: source, diagrams, layers, boxNotes, ids }: ArticleCopy,
  changes: Partial<Article>,
  now: IsoDateTime,
): void {
  const renamed = (id: Id): Id => ids.get(id) ?? id;
  const dates = { createdAt: now, updatedAt: now };
  const { isTemplate: _none, ...article } = source;
  tx.put('articles', {
    ...article,
    id: renamed(article.id),
    documentId: article.documentId && renamed(article.documentId),
    ...dates,
    ...changes,
  });
  for (const diagram of diagrams) {
    const { id, ownerId } = diagram;
    tx.put('diagrams', { ...diagram, id: renamed(id), ownerId: renamed(ownerId), ...dates });
  }
  for (const layer of layers) {
    const { id, diagramId, drawingId } = layer;
    tx.put('layers', {
      ...layer,
      id: renamed(id),
      diagramId: renamed(diagramId),
      drawingId: renamed(drawingId),
      ...dates,
    });
  }
  for (const note of boxNotes) {
    const { id, diagramId, documentId } = note;
    tx.put('boxNotes', {
      ...note,
      id: renamed(id),
      diagramId: renamed(diagramId),
      documentId: documentId && renamed(documentId),
      ...dates,
    });
  }
}

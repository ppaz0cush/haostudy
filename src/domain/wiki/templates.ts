import type { Id, IsoDateTime } from '../entities/common';
import { createId } from '../ids';
import type { Article, BoxNote, Diagram, DiagramLayer, WikiRecords } from './records';
import type { WikiTx } from './transaction';
import { ancestorsOf, articleTree, withDescendants } from './tree';

/** Whether an article is a template or in one. */
export const isInTemplate = (articles: ReadonlyMap<Id, Article>, id: Id): boolean =>
  Boolean((ancestorsOf(articles, id)[0] ?? articles.get(id))?.isTemplate);

/** The templates in the order of the user, each with everything in it. */
export const articleTemplates = (articles: ReadonlyMap<Id, Article>): readonly Article[] =>
  (articleTree(articles).get(null) ?? []).filter(({ isTemplate }) => isTemplate);

/** What the user has written, for wherever he looks for something. */
export function withoutTemplates(articles: ReadonlyMap<Id, Article>): ReadonlyMap<Id, Article> {
  const inTemplates = new Set(
    articleTemplates(articles).flatMap(({ id }) => withDescendants(articles, id)),
  );
  return inTemplates.size === 0
    ? articles
    : new Map([...articles].filter(([id]) => !inTemplates.has(id)));
}

/** A whole article that is going to be copied, and what everything in it is called in the copy. */
export interface ArticleCopy {
  rootId: Id;
  articles: readonly Article[];
  diagrams: readonly Diagram[];
  layers: readonly DiagramLayer[];
  boxNotes: readonly BoxNote[];
  /** Grows with the texts and drawings, which are copied one after the other. */
  ids: Map<Id, Id>;
}

export function planArticleCopy(
  records: WikiRecords,
  rootId: Id,
  { withInner, withDiagrams }: { withInner: boolean; withDiagrams: boolean },
): ArticleCopy {
  const inside = withInner ? withDescendants(records.articles, rootId) : [rootId];
  const articles = inside.flatMap((id) => records.articles.get(id) ?? []);
  const owners = new Set(withDiagrams ? inside : []);
  const diagrams = [...records.diagrams.values()].filter(({ ownerId }) => owners.has(ownerId));
  const shown = new Set(diagrams.map(({ id }) => id));
  const layers = [...records.layers.values()].filter(({ diagramId }) => shown.has(diagramId));
  const boxNotes = [...records.boxNotes.values()].filter(({ diagramId }) => shown.has(diagramId));
  const ids = new Map<Id, Id>();
  articles.forEach(({ id }) => ids.set(id, createId('art')));
  diagrams.forEach(({ id }) => ids.set(id, createId('dgm')));
  layers.forEach(({ id }) => ids.set(id, createId('lay')));
  boxNotes.forEach(({ id }) => ids.set(id, createId('not')));
  for (const { documentId } of [...articles, ...boxNotes]) {
    if (documentId) ids.set(documentId, createId('doc'));
  }
  return { rootId, articles, diagrams, layers, boxNotes, ids };
}

/** Adds the copy. `root` says what is different about the article itself. */
export function addArticleCopy(
  tx: WikiTx,
  { rootId, articles, diagrams, layers, boxNotes, ids }: ArticleCopy,
  root: Partial<Article>,
  now: IsoDateTime,
): void {
  const renamed = (id: Id): Id => ids.get(id) ?? id;
  const dates = { createdAt: now, updatedAt: now };
  for (const { isTemplate: _none, ...article } of articles) {
    const isRoot = article.id === rootId;
    tx.put('articles', {
      ...article,
      id: renamed(article.id),
      parentId: article.parentId && renamed(article.parentId),
      documentId: article.documentId && renamed(article.documentId),
      ...dates,
      ...(isRoot && root),
    });
  }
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

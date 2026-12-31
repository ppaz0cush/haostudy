import type { Id, Timestamps } from '../entities/common';

/** What the app calls a wiki: a text with diagrams. They are all beside each other, on the pages that the user puts them on. */
export interface Article extends Timestamps {
  id: Id;
  title: string;
  /** Null as long as nothing was written. */
  documentId: Id | null;
  /** A pattern for new ones. */
  isTemplate?: boolean;
  /** Its tags. */
  topicIds: readonly Id[];
  /** The pages that it is on. */
  subpageIds: readonly Id[];
  order: number;
}

/** What an article is called where it has no title yet. */
export const articleTitle = ({ title }: Pick<Article, 'title'>): string =>
  title.replace(/\s+/g, ' ').trim() || 'Untitled';

/** Several drawings about the same thing, from the overview to the details. */
export interface Diagram extends Timestamps {
  id: Id;
  ownerType: 'article' | 'template';
  ownerId: Id;
  name: string;
  order: number;
}

/** One of the drawings of a diagram. */
export interface DiagramLayer extends Timestamps {
  id: Id;
  diagramId: Id;
  name: string;
  drawingId: Id;
  order: number;
}

/** What a box in a diagram is about. The box has its address as a link, so copies of it within one article share it. */
export interface BoxNote extends Timestamps {
  id: Id;
  diagramId: Id;
  title: string;
  documentId: Id | null;
}

export interface WikiTables {
  articles: Article;
  diagrams: Diagram;
  layers: DiagramLayer;
  boxNotes: BoxNote;
}
export type WikiTable = keyof WikiTables;
export const WIKI_TABLES = ['articles', 'diagrams', 'layers', 'boxNotes'] as const;

export type WikiRecords = { readonly [K in WikiTable]: ReadonlyMap<Id, WikiTables[K]> };

/** One record before and after a step. */
export type WikiChange = {
  [K in WikiTable]: {
    table: K;
    id: Id;
    before: WikiTables[K] | undefined;
    after: WikiTables[K] | undefined;
  };
}[WikiTable];

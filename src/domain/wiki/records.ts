import type { Id, Timestamps } from '../entities/common';

/** A page of the Wiki. Articles are inside of each other, as deep as the user likes. */
export interface Article extends Timestamps {
  id: Id;
  /** Null for those at the top. */
  parentId: Id | null;
  title: string;
  /** Null as long as nothing was written. */
  documentId: Id | null;
  /** A pattern for new articles, with everything in it. Only for one at the top. */
  isTemplate?: boolean;
  /** Its tags. */
  topicIds: readonly Id[];
  order: number;
}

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

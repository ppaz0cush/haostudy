import type { Id, IsoDateTime, Timestamps } from './common';

/**
 * Rich text is stored as a tree of blocks. The shape is our own and is structurally compatible
 * with BlockNote, so the editor can be replaced by writing one adapter.
 *
 * A document may come from a newer version of the app. When it contains blocks, inline content,
 * styles or properties that this version does not know, it is only shown and stays as it is.
 */
export interface DocText {
  type: 'text';
  text: string;
  styles: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strike?: boolean;
    code?: boolean;
    textColor?: string;
    backgroundColor?: string;
    /** What the user has noted on these words: Markdown with the few things that `src/domain/notes` knows. */
    note?: string;
  };
}

export interface DocLink {
  type: 'link';
  href: string;
  content: DocText[];
}

export type DocInline = DocText | DocLink;

export interface DocTableCell {
  type: 'tableCell';
  content: DocInline[];
  props?: Record<string, string | number | boolean>;
}

export interface DocTable {
  type: 'tableContent';
  columnWidths?: (number | null | undefined)[];
  headerRows?: number;
  headerCols?: number;
  rows: { cells: (DocTableCell | DocInline[])[] }[];
}

export interface DocBlock {
  id: string;
  type: string;
  /** Each kind has its own (`BLOCK_KINDS`), and every block can have a `note`. */
  props: Record<string, string | number | boolean | undefined>;
  content?: DocInline[] | DocTable;
  children: DocBlock[];
}

export interface RichDocument extends Timestamps {
  id: Id;
  format: 'blocks';
  formatVersion: 1;
  blocks: DocBlock[];
  /** Derived from blocks. Used for previews and by the search. */
  plainText: string;
}

/** A binary file referenced from documents as `attachment:<id>`; never embedded in them. */
export interface Attachment {
  id: Id;
  name: string;
  mimeType: string;
  size: number;
  blob: Blob;
  createdAt: IsoDateTime;
}

const ATTACHMENT_SCHEME = 'attachment:';

export const attachmentUrl = (id: Id): string => `${ATTACHMENT_SCHEME}${id}`;

export const attachmentIdFromUrl = (url: string): Id | null =>
  url.startsWith(ATTACHMENT_SCHEME) ? url.slice(ATTACHMENT_SCHEME.length) : null;

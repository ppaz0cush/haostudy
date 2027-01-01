import type { DocBlock, Id } from '@/domain';

/** Something to read, with or without a page or an address of its own. */
export interface Item {
  text: string;
  /** An address as documents have it, for example `/concepts/<id>`. */
  url?: string;
}

/** What is written to a backup once as Markdown and once as HTML. */
export interface Page {
  /** Without the ending. */
  path: string;
  title: string;
  facts: { name: string; items: Item[] }[];
  /** Plain text, such as a description. */
  text: string;
  blocks: readonly DocBlock[];
  lists: { title: string; text: string; items: Item[] }[];
}

/** Where an address of the app leads to in the backup, seen from the page that contains it. */
export interface Addresses {
  /** Null when nothing can be opened there. */
  resolve: (url: string) => string | null;
  /** What the page there is called. */
  title: (url: string) => string;
  /** The picture of a drawing, its text in case there is none, and the notes on it, which no picture shows. */
  drawing: (id: Id) => {
    picture: string | null;
    text: string;
    notes: { on: string; note: string }[];
  };
}

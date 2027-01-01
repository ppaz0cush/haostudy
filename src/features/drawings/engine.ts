import type { LucideIcon } from 'lucide-react';
import type { ComponentType, Ref } from 'react';
import type { DrawingContent, Id, JsonValue, Space } from '@/domain';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';

export type PasteLinks = (links: readonly string[]) => Promise<ReadonlyMap<string, string | null>>;

/** What an engine hands over when something was drawn. */
export interface DrawingDraft {
  formatVersion: number;
  /** Null when nothing is on the canvas. */
  scene: JsonValue;
  plainText: string;
  /** The engine's ids of all files that the scene uses. */
  fileIds: readonly string[];
  /** Null for a file that could not be loaded. It stays part of the drawing. */
  readFile: (fileId: string) => Blob | null;
}

export type ReadFile = (attachmentId: Id) => Promise<Blob>;

/** What is selected on the canvas. */
export interface SelectedShapes {
  ids: readonly string[];
  /** The words in it. Empty when there are none, or several that belong to different things. */
  words: string;
  /** Where all of it leads to; null when nothing or not all of it leads there. */
  link: string | null;
}

export interface DrawnSelection {
  /** The same object for as long as nothing of it changes, although the canvas moves in every frame. */
  shapes: SelectedShapes;
  /** Where it is, in pixels from the upper left corner of the canvas. */
  box: { left: number; top: number; right: number; bottom: number };
}

/** A copy of shapes on their way to another drawing. Only the engine knows what it is. */
export type TakenShapes = object;

/** What can be done with a canvas from outside. */
export interface DrawingHandle {
  /** One step for undo. Null takes the link away. */
  setLink: (ids: readonly string[], link: string | null) => void;
  /** Moves the canvas only as far as needed to show an element, once something beside it has taken its room. */
  reveal: (elementId: string) => void;
  /** Null when none of them is there. */
  take: (ids: readonly string[]) => TakenShapes | null;
  focus: () => void;
  /**
   * For keys that are pressed beside the canvas. Returns false where only the canvas itself knows what was done in it; a mindmap
   * has it in one order with what was done to the knowledge.
   */
  undo: () => boolean;
  redo: () => boolean;
}

/** What a mindmap needs of the rest of the app. Whoever shows one brings it along. */
export interface MapSupport {
  /** The histories that belong to undo, and what is open: undo never takes back that it was created. */
  scopes: readonly string[];
  openId?: Id;
  /** Finds what a branch leads to, or creates a concept for it. */
  pickLink: (
    anchor: PopupAnchor,
    words: string,
    options: {
      onChosen: (link: string) => void;
      onCreated: (link: string) => void;
      /** In Tech and Life, instead of `onCreated`: the branch becomes a concept with this name. */
      onNamed?: (title: string) => void;
    },
  ) => void;
  /** The concept on whose page it is, in Tech and Life. */
  pageOf?: Id | null;
  /** Returns the link to it. */
  createConcept: (title: string) => string;
  /** Returns the id of the connection. Null where concepts have none. */
  connect: ((sourceId: Id, targetId: Id) => Id | null) | null;
  connectionKinds: (id: Id) => MenuEntry[];
  connectionMenu: (id: Id, anchor: PopupAnchor) => MenuEntry[];
  removeConnection: (id: Id) => void;
}

/** How much of the drawing is shown. */
export interface DrawingView {
  x: number;
  y: number;
  zoom: number;
}

/** Of a canvas that is a part of a page, instead of covering the app. */
export interface OnPageProps {
  /** Only to be looked at: a click on something that leads somewhere goes there. */
  isReadOnly: boolean;
  /** Without it, everything is shown. Read once. */
  view: DrawingView | undefined;
  onView: (view: DrawingView) => void;
  /** A concept or question, or a shape. It, or what leads there, is shown in the middle. */
  focusId: Id | null;
  /** Shapes from another drawing. They are added as soon as one can draw. */
  arriving?: TakenShapes | null | undefined;
  onArrived?: (() => void) | undefined;
  /** Says what becomes of the links of pasted shapes. Null takes one away. */
  onPasteLinks?: PasteLinks | undefined;
  /** Null when nothing is selected, or something is happening to it. */
  onSelect: (selection: DrawnSelection | null) => void;
  /** What the user calls the place that a link leads to; null for an address outside of the app. */
  nameOfLink: (link: string) => string | null;
  handle: Ref<DrawingHandle>;
  /** Whether the canvas may have the cursor. Asked when it is ready, because the user may have begun to write somewhere else meanwhile. */
  mayTakeFocus: () => boolean;
}

export interface DrawingEditorProps {
  drawingId: Id;
  /** The concept on whose page it is. What becomes a concept here gets its topics. Only in Tech and Life, and null when nobody knows it. */
  pageOf?: Id | null | undefined;
  /** Another value takes the place of what is on the canvas. What the canvas has reported itself must not come back here. */
  content: DrawingContent;
  theme: 'light' | 'dark';
  readFile: ReadFile;
  /** Called for every change; `read` is only called when it is time to save. */
  onChange: (read: () => DrawingDraft) => void;
  /** Whether something is not part of the drawing yet. Called after `onChange` when it has arrived. */
  onBusy: (isBusy: boolean) => void;
  /** Whether a text is open on the canvas. Called after `onChange` when it is closed. Until then, `content` has to stay as it is. */
  onWriting: (isWriting: boolean) => void;
  onClose: () => void;
  onLink: (link: string, event: { ctrlKey: boolean; metaKey: boolean }, elementId: string) => void;
  onPage?: OnPageProps;
  /** Only used by mindmaps. Until it is there, a branch cannot lead to anything new. */
  mapSupport?: MapSupport | undefined;
}

/** What stands at the corner of something drawn: ↗ for a concept, ● for a note. */
export interface PlacedSigns {
  id: string;
  /** Where they end, in the coordinates of the drawing. */
  x: number;
  y: number;
  name: string;
  note: string;
  conceptId: Id | null;
}

/** As wide as there is room for it, like an image. In its style, because the text editor has a rule for every SVG that is stronger than our classes. */
export const FITS_PAGE = { width: '100%', height: 'auto' } as const;

/** Of a picture on a page that is drawn anew from what is stored and from the knowledge. */
export interface LivePictureProps {
  content: DrawingContent;
  /** Shows the note of something on it. Left out where its signs cannot be used. */
  onNote?: ((id: string, anchor: Element, isWriting: boolean) => void) | undefined;
}

interface DrawingPicture {
  /** For a light background, and complete: fonts and images are embedded. */
  svg: string;
  width: number;
  height: number;
}

/**
 * A kind of drawing, as it is offered wherever something new can be drawn. Everything of it is in a folder of its own here, and a line in engines.ts. It stays as long as
 * there are drawings in its format.
 */
export interface DrawingKind {
  /** `DrawingContent.format` of everything that is drawn with it. */
  format: string;
  /** What the user calls it: “Mindmap”. */
  label: string;
  icon: LucideIcon;
  /** Other names by which somebody could look for it. */
  aliases: readonly string[];
  /** What a new one begins with. */
  empty: DrawingContent;
  /** Its engine is a chunk of its own, because that is large. */
  load: () => Promise<DrawingEngine>;
  /**
   * Its picture on a page, for a kind that depends on more than what is stored with it, such as names and lines. Without it, the stored picture is shown. It is loaded with the
   * app, so it is small.
   */
  Picture?: ComponentType<LivePictureProps>;
  /** For a stored picture: where on the drawing the signs of its nodes and arrows belong. */
  signsOn?: (content: DrawingContent) => readonly PlacedSigns[];
  /** Where new ones are offered, if not everywhere. One that exists is opened in every workspace. */
  spaces?: readonly Space[];
}

/**
 * Everything the app needs from a drawing library. Only the folder of an engine may import its
 * library, so replacing it means adding a folder and a line in engines.ts.
 */
export interface DrawingEngine {
  Editor: ComponentType<DrawingEditorProps>;
  /** Fails when a file is missing, because the result replaces a picture that may have it. */
  renderPicture: (content: DrawingContent, readFile: ReadFile) => Promise<DrawingPicture>;
}

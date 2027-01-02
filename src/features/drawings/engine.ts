import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';
import type { DrawingContent, Id, JsonValue } from '@/domain';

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

/** How much of the drawing is shown. */
export interface DrawingView {
  x: number;
  y: number;
  zoom: number;
}

export interface DrawingEditorProps {
  drawingId: Id;
  /** The concept on whose page it is. What becomes a concept here gets its topics. Null when nobody knows it. */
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
  /** What he has looked for is on it somewhere. Another object asks for it again. An engine that cannot show it leaves it. */
  find?: { words: string; request: number } | null | undefined;
  onClose: () => void;
  onLink: (link: string, event: { ctrlKey: boolean; metaKey: boolean }) => void;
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
  /** What a new one begins with. `name` is that of the concept on whose page it is. */
  begin: (name: string) => DrawingContent;
  /** Its engine is a chunk of its own, because that is large. */
  load: () => Promise<DrawingEngine>;
  /**
   * Its picture on a page, for a kind that depends on more than what is stored with it, such as names and lines. Without it, the stored picture is shown. It is loaded with the
   * app, so it is small.
   */
  Picture?: ComponentType<LivePictureProps>;
  /** For a stored picture: where on the drawing the signs of its nodes and arrows belong. */
  signsOn?: (content: DrawingContent) => readonly PlacedSigns[];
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

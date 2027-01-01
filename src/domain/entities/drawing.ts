import type { Id, Timestamps } from './common';

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue | undefined };

/** A drawing that a document or a board shows by its id. The library that drew it is only known by `format`. */
export interface Drawing extends Timestamps {
  id: Id;
  content: DrawingContent;
  /** A picture for reading. It can always be made again from the content. */
  preview: DrawingPreview | null;
  /** Versions that were made elsewhere at the same time. They stay until the user has decided. */
  conflicts: DrawingContent[];
}

/** Replaced as a whole, because its parts only fit to each other. */
export interface DrawingContent {
  /** Names the engine that understands `scene`. */
  format: string;
  /** The engine's own version of its format. */
  formatVersion: number;
  /** Exactly what the engine exports. Nothing outside of the engine looks into it. */
  scene: JsonValue;
  /** The attachment behind each of the engine's file ids. */
  files: Record<string, Id>;
  /** The text in the drawing. Used for descriptions and by the search. */
  plainText: string;
}

/** Which engine new drawings are made with. */
export const EMPTY_DRAWING: DrawingContent = {
  format: 'excalidraw',
  formatVersion: 0,
  scene: null,
  files: {},
  plainText: '',
};

/** Its scene is our own: `src/domain/mindmap`. */
export const MINDMAP_FORMAT = 'mindmap';

export const EMPTY_MINDMAP: DrawingContent = {
  ...EMPTY_DRAWING,
  format: MINDMAP_FORMAT,
  formatVersion: 1,
};

/** A knowledge graph. Its scene is our own as well: `src/domain/graph`. Only Tech and Life have them. */
export const GRAPH_FORMAT = 'graph';

export const EMPTY_GRAPH: DrawingContent = {
  ...EMPTY_DRAWING,
  format: GRAPH_FORMAT,
  formatVersion: 1,
};

/** What takes the place of a drawing that a board has lost, so that the board stays what it is. */
export const emptyDrawingFor = ({ isMindmap }: { isMindmap: boolean }): DrawingContent =>
  isMindmap ? EMPTY_MINDMAP : EMPTY_DRAWING;

export interface DrawingPreview {
  /** An SVG made for a light background, which needs no engine to be shown. */
  attachmentId: Id;
  width: number;
  height: number;
  /** Fingerprint of the content it shows. */
  contentKey: string;
}

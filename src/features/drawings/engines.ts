import type { DrawingEngine, DrawingKind } from './engine';
import { excalidraw } from './excalidraw/kind';
import { graph } from './graph/kind';
import { mindmap } from './mindmap/kind';

/** In the order in which they are offered. Keep one as long as drawings in its format exist. */
export const DRAWING_KINDS: readonly DrawingKind[] = [graph, mindmap, excalidraw];

export const kindOf = (format: string): DrawingKind | undefined =>
  DRAWING_KINDS.find((kind) => kind.format === format);

export const canDraw = (format: string): boolean => kindOf(format) !== undefined;

export async function loadEngine(format: string): Promise<DrawingEngine> {
  const kind = kindOf(format);
  if (!kind) throw new Error(`This version of HaoStudy cannot open “${format}” drawings.`);
  try {
    return await kind.load();
  } catch (cause) {
    throw new Error('HaoStudy needs a connection for that. Your data is safe.', { cause });
  }
}

import type { DrawingContent } from '@/domain';
import type { DrawingEngine } from './engine';

/** Keep an engine as long as drawings in its format exist. */
const ENGINES: Record<string, () => Promise<DrawingEngine>> = {
  excalidraw: () => import('./excalidraw').then(({ excalidrawEngine }) => excalidrawEngine),
};

export const EMPTY_DRAWING: DrawingContent = {
  format: 'excalidraw',
  formatVersion: 0,
  scene: null,
  files: {},
  plainText: '',
};

export const canDraw = (format: string): boolean => format in ENGINES;

export async function loadEngine(format: string): Promise<DrawingEngine> {
  const load = ENGINES[format];
  if (!load) throw new Error(`This version of HaoStudy cannot open “${format}” drawings.`);
  try {
    return await load();
  } catch (cause) {
    throw new Error('HaoStudy needs a connection for that. Your data is safe.', { cause });
  }
}

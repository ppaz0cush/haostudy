import type { DrawingEngine } from '../engine';
import { ExcalidrawEditor } from './ExcalidrawEditor';
import { renderPicture } from './render-picture';

export const excalidrawEngine: DrawingEngine = { Editor: ExcalidrawEditor, renderPicture };

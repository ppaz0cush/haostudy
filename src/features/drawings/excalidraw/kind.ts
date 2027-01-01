import { PenTool } from 'lucide-react';
import { EMPTY_DRAWING } from '@/domain';
import type { DrawingKind } from '../engine';

export const excalidraw: DrawingKind = {
  format: EMPTY_DRAWING.format,
  label: 'Excalidraw',
  icon: PenTool,
  aliases: ['drawing', 'sketch', 'whiteboard', 'boxes', 'diagram'],
  empty: EMPTY_DRAWING,
  load: () => import('.').then(({ excalidrawEngine }) => excalidrawEngine),
};

import { PenTool } from 'lucide-react';
import { useEntities } from '@/data';
import { EMPTY_DRAWING, readElements } from '@/domain';
import type { DrawingKind } from '../engine';
import { placeSigns } from './concept-links';

export const excalidraw: DrawingKind = {
  format: EMPTY_DRAWING.format,
  label: 'Excalidraw',
  icon: PenTool,
  aliases: ['drawing', 'sketch', 'whiteboard', 'boxes', 'diagram'],
  begin: () => EMPTY_DRAWING,
  signsOn: ({ scene }) =>
    placeSigns(readElements(scene), (id) => useEntities.getState().concepts.has(id)),
  load: () => import('.').then(({ excalidrawEngine }) => excalidrawEngine),
};

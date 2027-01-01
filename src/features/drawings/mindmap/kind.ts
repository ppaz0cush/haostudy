import { Network } from 'lucide-react';
import { EMPTY_MINDMAP, MINDMAP_FORMAT } from '@/domain';
import type { DrawingKind } from '../engine';
import { LiveMapPicture } from './MapPicture';

export const mindmap: DrawingKind = {
  format: MINDMAP_FORMAT,
  label: 'Mindmap',
  icon: Network,
  aliases: ['mind map', 'brainstorm', 'tree', 'branches', 'xmind', 'ideas'],
  empty: EMPTY_MINDMAP,
  Picture: LiveMapPicture,
  load: () => import('.').then(({ mindmapEngine }) => mindmapEngine),
};

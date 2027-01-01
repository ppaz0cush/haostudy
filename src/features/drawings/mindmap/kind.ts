import { Network } from 'lucide-react';
import { beginMindmap, MINDMAP_FORMAT } from '@/domain';
import type { DrawingKind } from '../engine';
import { LiveMapPicture } from './LiveMapPicture';

export const mindmap: DrawingKind = {
  format: MINDMAP_FORMAT,
  label: 'Mindmap',
  icon: Network,
  aliases: ['mind map', 'brainstorm', 'tree', 'branches', 'xmind', 'ideas'],
  begin: beginMindmap,
  Picture: LiveMapPicture,
  load: () => import('.').then(({ mindmapEngine }) => mindmapEngine),
};

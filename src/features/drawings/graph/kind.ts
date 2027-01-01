import { Waypoints } from 'lucide-react';
import { EMPTY_GRAPH, GRAPH_FORMAT } from '@/domain';
import type { DrawingKind } from '../engine';
import { GraphPicture } from './GraphPicture';

export const graph: DrawingKind = {
  format: GRAPH_FORMAT,
  label: 'Knowledge graph',
  icon: Waypoints,
  aliases: ['graph', 'concept map', 'board', 'nodes', 'arrows', 'network', 'overview'],
  empty: EMPTY_GRAPH,
  load: () => import('.').then(({ graphEngine }) => graphEngine),
  Picture: GraphPicture,
  // The others do not have the lines between concepts that it lives from, or keep their boards until they are gone.
  spaces: ['tech', 'life'],
};

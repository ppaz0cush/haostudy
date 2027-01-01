import { Waypoints } from 'lucide-react';
import { EMPTY_GRAPH, GRAPH_FORMAT } from '@/domain';
import type { DrawingKind } from '../engine';
import { GraphPicture } from './GraphPicture';

export const graph: DrawingKind = {
  format: GRAPH_FORMAT,
  label: 'Knowledge graph',
  icon: Waypoints,
  aliases: ['graph', 'concept map', 'board', 'nodes', 'arrows', 'network', 'overview'],
  begin: () => EMPTY_GRAPH,
  load: () => import('.').then(({ graphEngine }) => graphEngine),
  Picture: GraphPicture,
};

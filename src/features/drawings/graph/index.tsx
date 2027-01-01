import { useEntities } from '@/data';
import { PICTURE_COLORS } from '../colors';
import type { DrawingEngine } from '../engine';
import { pictureOf } from '../picture-of';
import { GraphEditor } from './GraphEditor';
import { GraphSvg } from './GraphSvg';

export const graphEngine: DrawingEngine = {
  Editor: GraphEditor,
  renderPicture: (content) =>
    pictureOf(() => (
      <GraphSvg content={content} knowledge={useEntities.getState()} colors={PICTURE_COLORS} />
    )),
};

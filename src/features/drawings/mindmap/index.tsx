import { useEntities } from '@/data';
import { PICTURE_COLORS } from '../colors';
import type { DrawingEngine } from '../engine';
import { pictureOf } from '../picture-of';
import { MapPicture } from './MapPicture';
import { MindmapEditor } from './MindmapEditor';

export const mindmapEngine: DrawingEngine = {
  Editor: MindmapEditor,
  renderPicture: (content) =>
    pictureOf(() => (
      <MapPicture
        content={content}
        knowledge={useEntities.getState()}
        colors={PICTURE_COLORS}
        isForFile
      />
    )),
};

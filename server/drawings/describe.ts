import { EMPTY_DRAWING, MINDMAP_FORMAT, type DrawingContent } from '@/domain';
import { ApiError } from '../http/errors';
import { describeElements } from './excalidraw/describe';
import { describeBranches } from './mindmap/describe';
import type { DrawnElement } from './schema';

/** What is drawn, in a simple form that is the same for every kind of drawing. */
export function describeContent(content: DrawingContent): DrawnElement[] {
  switch (content.format) {
    case MINDMAP_FORMAT:
      return describeBranches(content);
    case EMPTY_DRAWING.format:
      return describeElements(content);
    default:
      throw new ApiError(
        'refused',
        `This drawing was made with “${content.format}”, whose elements HaoStudy does not know here. Only its text can be read`,
      );
  }
}

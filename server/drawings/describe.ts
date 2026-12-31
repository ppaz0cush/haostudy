import { MINDMAP_FORMAT, type DrawingContent } from '@/domain';
import { describeElements } from './excalidraw/describe';
import { describeBranches } from './mindmap/describe';
import type { DrawnElement } from './schema';

/** What is drawn, in a simple form that is the same for every kind of drawing. */
export const describeContent = (content: DrawingContent): DrawnElement[] =>
  content.format === MINDMAP_FORMAT ? describeBranches(content) : describeElements(content);

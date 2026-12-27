import type { DrawingContent } from '@/domain';
import { describeElements } from '../../drawings/excalidraw/describe';
import { EMPTY_DRAWING } from '../../drawings/excalidraw/scene';

/** What is drawn, in the form in which save_drawing takes it, so that an AI can say what it wants to change. */
export function describeDrawing(stored: string): string {
  const content = JSON.parse(stored) as DrawingContent;
  if (content.format !== EMPTY_DRAWING.format) {
    return `HaoStudy knows only the words of this drawing, and save_drawing cannot change it:\n\n${content.plainText}`;
  }
  const elements = describeElements(content).map((element) => JSON.stringify(element));
  if (elements.length === 0) return 'Nothing is drawn here.';
  return ['Its elements, as save_drawing takes them:', ...elements].join('\n');
}

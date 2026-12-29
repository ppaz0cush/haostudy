import { EMPTY_DRAWING, type DrawingContent } from '@/domain';
import { describeElements } from '../../drawings/excalidraw/describe';
import { read } from '../../shared/read';
import { withIds } from '../../shared/selection';
import { listed, paragraphs } from './thing';

/** What is drawn, in the form in which save_drawing takes it, so that an AI can say what it wants to change. */
export async function describeDrawing(db: D1Database, stored: string): Promise<string> {
  const content = JSON.parse(stored) as DrawingContent;
  if (content.format !== EMPTY_DRAWING.format) {
    return `HaoStudy knows only the words of this drawing, and save_drawing cannot change it:\n\n${content.plainText}`;
  }
  const elements = describeElements(content);
  if (elements.length === 0) return 'Nothing is drawn here.';
  const linked = [...new Set(elements.flatMap(({ linkTo }) => linkTo ?? []))];
  return paragraphs(
    [
      'Its elements, as save_drawing takes them:',
      ...elements.map((element) => JSON.stringify(element)),
    ].join('\n'),
    await describeLinked(db, linked),
  );
}

/** An element only has the id of what it links to. */
async function describeLinked(db: D1Database, ids: readonly string[]): Promise<string> {
  if (ids.length === 0) return '';
  const { concepts, questions } = await read(db, {
    concepts: withIds('concepts', ids),
    questions: withIds('questions', ids),
  });
  const titles = new Map([
    ...concepts.map(({ id, value }) => [id, `the concept "${value.title}"`] as const),
    ...questions.map(({ id, value }) => [id, `the question "${value.title}"`] as const),
  ]);
  return listed(
    'What they link to:',
    ids.map((id) => `${id}: ${titles.get(id) ?? 'does not exist any more'}`),
  );
}

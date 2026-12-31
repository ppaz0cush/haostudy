import { EMPTY_DRAWING, MINDMAP_FORMAT, type DrawingContent } from '@/domain';
import { describeContent } from '../../drawings/describe';
import { outlineOf } from '../../drawings/mindmap/describe';
import { read } from '../../shared/read';
import { withIds } from '../../shared/selection';
import { listed, paragraphs } from './thing';

/** What is drawn, so that an AI can talk about it without seeing it. */
export async function describeDrawing(db: D1Database, stored: string): Promise<string> {
  const content = JSON.parse(stored) as DrawingContent;
  if (content.format === MINDMAP_FORMAT) return describeMindmap(db, content);
  if (content.format !== EMPTY_DRAWING.format) {
    return `HaoStudy knows only the words of this drawing:\n\n${content.plainText}`;
  }
  const elements = describeContent(content);
  if (elements.length === 0) return 'Nothing is drawn here.';
  const linked = [...new Set(elements.flatMap(({ linkTo }) => linkTo ?? []))];
  return paragraphs(
    [
      'What is drawn, those further back first. x grows to the right, and y downwards:',
      ...elements.map((element) => JSON.stringify(element)),
    ].join('\n'),
    await describeLinked(db, linked),
  );
}

/** An element only has the id of what it links to. */
async function describeLinked(db: D1Database, ids: readonly string[]): Promise<string> {
  if (ids.length === 0) return '';
  const { concepts, questions } = await titlesOf(db, ids);
  const found = new Map([
    ...concepts.map(([id, title]) => [id, `the concept "${title}"`] as const),
    ...questions.map(([id, title]) => [id, `the question "${title}"`] as const),
  ]);
  return listed(
    'What they link to:',
    ids.map((id) => `${id}: ${found.get(id) ?? 'does not exist any more'}`),
  );
}

async function titlesOf(db: D1Database, ids: readonly string[]) {
  const { concepts, questions } = await read(db, {
    concepts: withIds('concepts', ids),
    questions: withIds('questions', ids),
  });
  return {
    concepts: concepts.map(({ id, value }) => [id, value.title] as const),
    questions: questions.map(({ id, value }) => [id, value.title] as const),
  };
}

async function describeMindmap(db: D1Database, content: DrawingContent): Promise<string> {
  const linked = [...new Set(describeContent(content).flatMap(({ linkTo }) => linkTo ?? []))];
  if (content.scene === null) return 'Nothing is on this mindmap.';
  const { concepts, questions } = await titlesOf(db, linked);
  const titles = new Map([...concepts, ...questions]);
  return paragraphs(
    'This is a mindmap. What is further to the right branches from what is above it. A branch says nothing about how two concepts are connected; the app also shows the connections between its concepts, which get_graph tells:',
    outlineOf(content, (id) => titles.get(id)),
  );
}

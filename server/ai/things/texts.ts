import { readDocument } from '../../documents/read';
import { getDrawing, getDrawingContent } from '../../drawings/drawings';
import type { DrawingAnswer } from '../../drawings/schema';
import { getFile } from '../../files/attachments';
import { readRecord } from '../../shared/read';
import { getTemplate } from '../../templates/templates';
import { PATHS } from '../addresses';
import { describeDrawing } from './drawn';
import { documentOf, fieldsOf, namesOf, paragraphs, textVersionOf, type Reader } from './thing';

export const readTemplate: Reader = async ({ DB: db }, id) => {
  const [{ name, markdown, topicIds, ...fields }, text] = await Promise.all([
    getTemplate(db, id),
    documentOf(db, id, 'markdown'),
  ]);
  return {
    title: name,
    text: markdown,
    path: PATHS.template(id),
    fields: { ...fields, topics: await namesOf(db, 'topics', topicIds), ...textVersionOf(text) },
  };
};

/** A text that belongs to nothing any more. What belongs to something is read together with it. */
export const readText: Reader = async ({ DB: db }, id) => {
  const { markdown = '', ...text } = await readDocument(db, id, 'markdown');
  return {
    title: 'A text that belongs to nothing',
    text: markdown,
    path: '/trash',
    fields: fieldsOf(text),
  };
};

async function pathOf(db: D1Database, shownIn: DrawingAnswer['shownIn']): Promise<string> {
  if (!shownIn) return '/';
  if (shownIn.type !== 'attempt') return PATHS[shownIn.type](shownIn.id);
  const { value } = await readRecord(db, 'attempts', shownIn.id);
  return PATHS.attempt(value.questionId, value.id);
}

export const readDrawing: Reader = async ({ DB: db }, id) => {
  const [drawing, content] = await Promise.all([
    getDrawing(db, id),
    getDrawingContent(db, id).then((stored) => describeDrawing(db, stored)),
  ]);
  const { text: _, ...fields } = drawing;
  const { shownIn, picture } = fields;
  return {
    title: !shownIn
      ? 'Drawing that no text shows'
      : shownIn.type === 'board'
        ? `What is drawn on the board "${shownIn.title}"`
        : `Drawing in "${shownIn.title}"`,
    text: paragraphs(
      content,
      picture
        ? `get_file with "${picture.fileId}" has the picture itself, as SVG.`
        : 'The app makes a picture of it as soon as the user sees it.',
    ),
    path: await pathOf(db, shownIn),
    fields,
  };
};

export const readFile: Reader = async ({ DB: db }, id) => {
  const file = await getFile(db, id);
  return {
    title: file.name,
    text: `A file of the kind ${file.mimeType} with ${file.size} bytes. get_file has what is in it.`,
    path: PATHS.file(id),
    fields: { ...file },
  };
};

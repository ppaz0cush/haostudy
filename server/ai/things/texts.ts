import { readDocument } from '../../documents/read';
import { describeDrawing } from '../../drawings/describe';
import { getDrawing, getDrawingContent } from '../../drawings/drawings';
import { getFile } from '../../files/attachments';
import { PATHS } from '../addresses';
import { fieldsOf, paragraphs, type Reader } from './thing';

/** A text that belongs to nothing any more. What belongs to something is read together with it. */
export const readText: Reader = async ({ DB: db }, id) => {
  const { markdown = '', ...text } = await readDocument(db, id, 'markdown');
  return {
    title: 'A text that belongs to nothing',
    text: markdown,
    path: PATHS.trash,
    fields: fieldsOf(text),
  };
};

export const readDrawing: Reader = async ({ DB: db }, id) => {
  const [drawing, content] = await Promise.all([
    getDrawing(db, id),
    getDrawingContent(db, id).then((stored) => describeDrawing(db, stored)),
  ]);
  const { text: _, ...fields } = drawing;
  const { shownIn, picture } = fields;
  return {
    title: shownIn ? `Drawing on the page of "${shownIn.title}"` : 'Drawing that no page shows',
    text: paragraphs(
      content,
      picture
        ? `get_file with "${picture.fileId}" has the picture itself, as SVG.`
        : 'The app makes a picture of it as soon as the user sees it.',
    ),
    path: shownIn ? PATHS.drawing(shownIn.id, id) : PATHS.trash,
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

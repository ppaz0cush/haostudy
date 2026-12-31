import { z } from '@hono/zod-openapi';
import { getDrawing } from '../../drawings/drawings';
import { getFile } from '../../files/attachments';
import { readStoredFile } from '../../files/files';
import type { FileAnswer } from '../../files/schema';
import { ApiError } from '../../http/errors';
import { PATHS, urlOf } from '../addresses';
import { readAddress } from '../pages';
import { MAX_ANSWER, partOf } from '../size';
import { tableOf } from '../things';
import { Answer, defineTool } from '../tool';

/** What AIs can look at. */
const IMAGE = /^image\/(png|jpeg|gif|webp)$/;
/** More takes longer to prepare than a request may. */
const MAX_IMAGE_BYTES = 750_000;

const TEXT = /^text\/|^image\/svg|[/+](json|xml|yaml|x-yaml|toml|javascript|sql|x-sh)$/;
/** Of many files the browser did not know what they are. */
const TEXT_NAME =
  /\.(txt|md|csv|tsv|log|json|ya?ml|toml|ini|conf|env|xml|html?|svg|css|sql|sh|[cm]?[jt]sx?|py|go|rs|java|kt|rb|php|c|h|cpp|cs|proto|tf|puml|mmd)$/i;
/** Each part needs all of it again. */
const MAX_TEXT_BYTES = 500_000;

const isText = ({ mimeType, name }: FileAnswer) => TEXT.test(mimeType) || TEXT_NAME.test(name);

export const getFileTool = defineTool({
  name: 'get_file',
  title: 'File',
  description: `An image or file from a text, where it stands as \`attachment:<id>\`. You get images (PNG, JPEG, GIF and WebP of up to 750 KB) to look at, and what is written in text files of up to 500 KB, long ones in parts. Of everything else, such as a PDF or a video, you get the name, the size and the address, which only the user can open.

With the id of a drawing you get its picture as SVG; what is in a drawing is easier to understand with fetch.`,
  effect: 'reads',
  input: z.strictObject({
    id: z.string().trim().min(1).max(2_000).meta({
      description: 'The id of a file or drawing, also with "attachment:" or "drawing:" before it',
    }),
    from: z.int().min(0).optional().meta({
      description: 'Where to go on in a long text file, see `next`',
    }),
  }),
  covers: ['GET /files/{id}', 'GET /files/{id}/content'],
  async run({ env: { DB: db, FILES }, origin, space }, { id: given, from }) {
    let id = readAddress(given, origin)?.id ?? given;
    if ((await tableOf(db, id)) === 'drawings') {
      const { picture } = await getDrawing(db, id);
      if (!picture) {
        throw new ApiError(
          'not_found',
          'The app has not made a picture of this drawing yet. fetch says what is in it',
        );
      }
      id = picture.fileId;
    }
    const file = await getFile(db, id);
    const answer = { ...file, url: urlOf({ origin, space }, PATHS.file(id)) };
    const isImage = IMAGE.test(file.mimeType) && file.size <= MAX_IMAGE_BYTES;
    if (!isImage && !(isText(file) && file.size <= MAX_TEXT_BYTES)) {
      return { ...answer, content: 'Only the user can open this, at the address `url`' };
    }
    const stored = await readStoredFile(FILES, file.sha256);
    if (!stored) throw new ApiError('not_found', 'The content of this file is missing');
    if (isImage) {
      return new Answer(answer, {
        type: 'image',
        data: new Uint8Array(await stored.arrayBuffer()).toBase64(),
        mimeType: file.mimeType,
      });
    }
    const { part, next } = partOf(await stored.text(), MAX_ANSWER - 2_000, from);
    return { ...answer, content: part, next };
  },
});

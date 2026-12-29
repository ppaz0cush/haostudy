import { z } from '@hono/zod-openapi';
import { addFile, storeContent } from '../../files/attachments';
import { ApiError } from '../../http/errors';
import { defineChange } from '../tool';

/** An AI writes every character of it, and the server has only a few milliseconds to read them. */
const LONGEST = 1_000_000;

export const uploadFileTool = defineChange({
  name: 'upload_file',
  title: 'Upload a file',
  description:
    'Stores a small image or another small file, so that a text can show it. Send the content either as `text` (for example an SVG or a CSV) or as `base64` (for example a PNG). Nothing shows the file until a text does: put the `markdown` of the answer into it with edit_text, save_concepts or save_questions. For larger files, tell the user to drag them into the text in the app. Do not make a diagram for him in this way: he draws himself, because he learns by it.',
  effect: 'changes',
  input: z.strictObject({
    name: z.string().trim().min(1).max(255).meta({ description: 'With its ending: "cache.png"' }),
    mimeType: z
      .string()
      .regex(/^[\w.+-]+\/[\w.+-]+$/, 'has to be the type of the file, such as image/png')
      .meta({ description: 'Such as image/png, image/svg+xml, application/pdf or text/csv' }),
    text: z.string().min(1).max(LONGEST).optional().meta({ description: 'The content as text' }),
    base64: z
      .string()
      .min(1)
      .max(LONGEST)
      .optional()
      .meta({ description: 'The content otherwise' }),
  }),
  covers: ['POST /files'],
  async run({ env, editor }, { name, mimeType, text, base64 }) {
    if ((text === undefined) === (base64 === undefined)) {
      throw new ApiError('bad_request', 'It needs either `text` or `base64`');
    }
    const content = text === undefined ? fromBase64(base64!) : new TextEncoder().encode(text);
    const file = await addFile(editor, { name, mimeType, ...(await storeContent(env, content)) });
    return { ...file, markdown: `![${name.replaceAll(/[[\]\\]/g, '')}](attachment:${file.id})` };
  },
});

function fromBase64(base64: string): Uint8Array<ArrayBuffer> {
  try {
    return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  } catch {
    throw new ApiError(
      'bad_request',
      'base64: is not valid. Send only the content, without "data:"',
    );
  }
}

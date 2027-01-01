import { z } from '@hono/zod-openapi';
import { findOnlyUsedHere } from '../../uses/only-here';
import { PATHS, urlOf } from '../addresses';
import { fitting, MAX_ANSWER, withShortTexts } from '../size';
import { defineTool } from '../tool';
import { MOST_AT_ONCE } from './saving';

/** With titles of this length there is room for everything that can be deleted at once. */
const ROOM_FOR_TITLE = 150;
const ROOM = MAX_ANSWER / 2 - 500;

export const previewDeletionTool = defineTool({
  name: 'preview_deletion',
  title: 'What would go along',
  description: `What could go along when concepts are deleted, and why the rest stays. It deletes nothing. Use it before you delete a concept with a drawing or with links to others, for example one for a whole subject: the concepts in the drawing are in \`goes\` when they are only used there, and so on, as deep as it goes. What is used elsewhere as well is in \`stays\` with the reason. For folders, table views, topics and fields you do not need it: no concept goes with them.

Then name the user every concept in \`goes\`, above all those where \`hasText\` is true, because something that he has written would go, and say what stays. What he wants to keep, send as \`keep\`, and look again: what is on the page of such a concept stays as well. After he has agreed, call delete_records with each concept that he wants to delete in \`records\`: it deletes only what is named there.`,
  effect: 'reads',
  input: z.strictObject({
    conceptIds: z.array(z.string()).min(1).max(MOST_AT_ONCE).meta({
      description: 'The concepts that he wants to delete in one step',
    }),
    keep: z.array(z.string()).max(200).optional().meta({
      description: 'Those on their pages that he wants to keep, although they are only used there',
    }),
  }),
  covers: [],
  async run({ env: { DB: db }, origin, space }, { conceptIds, keep }) {
    const found = await findOnlyUsedHere(db, [...new Set(conceptIds)], keep);
    const [goes, stays] = [found.goes, found.stays].map((concepts) =>
      concepts.map(({ because, ...concept }) => ({
        ...concept,
        ...(because.length > 0 && { because }),
        url: urlOf({ origin, space }, PATHS.concept(concept.id)),
      })),
    );
    return {
      goes: fitting(withShortTexts(goes!, ROOM_FOR_TITLE), ROOM),
      stays: fitting(withShortTexts(stays!, ROOM_FOR_TITLE), ROOM),
      total: { goes: goes!.length, stays: stays!.length },
      ...(goes!.length > MOST_AT_ONCE && {
        note: `delete_records takes ${MOST_AT_ONCE} at once, so this takes several calls with the same \`job\`. The user can also do it in one step in the app, in the menu of the concept`,
      }),
    };
  },
});

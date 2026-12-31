import { z } from '@hono/zod-openapi';
import { findOnlyHere, type Named } from '../../boards/only-here';
import { NAMES, notFound } from '../../shared/references';
import { PATHS, urlOf } from '../addresses';
import { fitting, MAX_ANSWER, withShortTexts } from '../size';
import { defineTool } from '../tool';
import { MOST_AT_ONCE } from './saving';

/** With titles of this length there is room for everything that can be deleted at once. */
export const ROOM_FOR_TITLE = 100;
const ROOM = MAX_ANSWER / 2 - 500;

/** Where the user does what is too much for an AI. */
export const IN_THE_APP =
  'The user can do it in the app: "Delete board and its concepts…" in the menu of the board, or for several selected boards';

const describe = ({ id, title, archivedAt }: Named) => ({
  type: NAMES.concepts,
  id,
  title,
  ...(archivedAt && { archived: true }),
});

export const previewDeletionTool = defineTool({
  name: 'preview_deletion',
  title: 'What would go with a board',
  description: `What would go if the user deleted boards together with the concepts that are only on them, and which of their concepts would stay, and why. It deletes nothing. Use it when he wants to delete a board with everything on it; for the board alone you do not need it.

A concept stays when it is on another board, in a question, a fundamental of a topic, linked in a text that stays, or connected with a concept that is not on these boards. Two concepts of these boards that are only connected with each other do not keep each other. Questions always stay.

Then name the user every concept in \`goes\`, and what stays. After he has agreed, call delete_records with \`keepNeeded\`: true and with the board and each of these concepts in \`records\`. What he wants to keep, leave out: it then keeps what it is connected with or links to, and \`stays\` in the answer names these. If he wants one of them deleted all the same, call delete_records again without \`keepNeeded\`, once he has named it. The texts and connections of what goes, go as well, and links to it lead nowhere.`,
  effect: 'reads',
  input: z.strictObject({
    boardIds: z.array(z.string()).min(1).max(MOST_AT_ONCE).meta({
      description:
        'The boards that would be deleted in one step. A concept that is only on two of them would go',
    }),
  }),
  covers: [],
  async run({ env: { DB: db }, origin, space }, { boardIds }) {
    const { boards, going, staying, questions } = await findOnlyHere(db, boardIds);
    const missing = boardIds.find((id) => !boards.some((board) => board.id === id));
    if (missing !== undefined) throw notFound('boards', missing);
    const goes = [
      ...boards.map(({ id, title }) => ({
        type: NAMES.boards,
        id,
        title,
        url: urlOf({ origin, space }, PATHS.board(id)),
      })),
      ...going.map((concept) => ({
        ...describe(concept),
        url: urlOf({ origin, space }, PATHS.concept(concept.id)),
      })),
    ];
    const stays = [
      ...staying.map(({ because, ...concept }) => ({ ...describe(concept), because })),
      ...questions.map(({ id, title }) => ({
        type: NAMES.questions,
        id,
        title,
        because: ['questions are never deleted with a board'],
      })),
    ];
    return {
      goes: fitting(withShortTexts(goes, ROOM_FOR_TITLE), ROOM),
      stays: fitting(withShortTexts(stays, ROOM_FOR_TITLE), ROOM),
      total: { goes: goes.length, stays: stays.length },
      ...(goes.length > MOST_AT_ONCE && {
        note: `These are more than the ${MOST_AT_ONCE} things that you can delete in one step. ${IN_THE_APP}`,
      }),
    };
  },
});

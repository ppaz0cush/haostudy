import { z } from '@hono/zod-openapi';
import { boardChange } from '../../boards/boards';
import { boardChangeSchema } from '../../boards/schema';
import { edit } from '../../shared/edit';
import { placed } from '../../shared/steps';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { ONLY_THE_USER_DRAWS } from './gone';
import { changeOne, which } from './saving';

export const saveBoardTool = defineChange({
  name: 'save_board',
  title: 'Save what is said about a board',
  description: `Changes what is said about a board that exists: its name, description, priority, topics and subpages. Only the fields that you send change. The description, topicIds and subpageIds are replaced as a whole: read the board first (fetch), keep what is there, and send its \`version\` along.

What is on a board only the user changes. He makes boards, places concepts, draws and connects himself, because he learns by it, and no tool does it for him. When he asks for that, read the board with fetch and be his tutor: say what is missing, what does not fit, and what he could draw or connect next, and why.`,
  effect: 'changes',
  input: z.strictObject({
    id: z.string().meta({ description: 'Of the board' }),
    version: which.version,
    ...boardChangeSchema.shape,
  }),
  about: 'boards',
  ifWrong: ONLY_THE_USER_DRAWS,
  covers: ['PATCH /boards/{id}'],
  run({ editor, origin, space }, board) {
    const { load, change } = placed('', () =>
      changeOne(board, { fields: boardChangeSchema, step: boardChange }),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { id, version, type, name } = change(copy);
        return { id, version, type, name, url: urlOf({ origin, space }, PATHS.board(id)) };
      },
    });
  },
});

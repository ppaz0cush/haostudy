import { z } from '@hono/zod-openapi';
import type { Id } from '@/domain';
import { boardChange, newBoard } from '../../boards/boards';
import { arrangement, newNodes, nodeChanges, removalOfNodes } from '../../boards/nodes';
import { boardChangeSchema, newBoardSchema, type BoardAnswer } from '../../boards/schema';
import { idList } from '../../http/schemas';
import { edit } from '../../shared/edit';
import { placed, type RecordStep } from '../../shared/steps';
import { PATHS } from '../addresses';
import { defineChange } from '../tool';
import { saveOne, which } from './saving';

const nodes = newBoardSchema.shape.nodes.meta({
  description:
    'Concepts to put on the board. Leave out x and y to have a good place found for them. One that is there already gets the place and look that you send, and stays as it is without any',
});
const removeConceptIds = idList.optional().meta({
  description: 'Concepts to take off the board. They still exist, with all of their connections',
});
const arrange = z.boolean().optional().meta({
  description:
    'true gives everything on a board that exists a new place, like "Arrange" in the app. Only for a board that you have just made yourself, or when the user asks for it',
});
const fieldsOfChange = boardChangeSchema.extend({ nodes, removeConceptIds, arrange });

function wholeChange(
  id: Id,
  {
    nodes: sent = [],
    removeConceptIds: gone = [],
    arrange: isRearranged = false,
    ...content
  }: z.output<typeof fieldsOfChange>,
): RecordStep<'boards', BoardAnswer> {
  const removal = removalOfNodes(id, gone);
  const placing = newNodes(id, sent);
  const look = nodeChanges(id, sent);
  const change = boardChange(id, content);
  const arranging = arrangement(
    id,
    sent.map(({ conceptId }) => conceptId),
  );
  return {
    ...change,
    load: [removal, placing, look, change, ...(isRearranged ? [arranging] : [])].flatMap(
      ({ load = [] }) => load,
    ),
    change: (copy, board) => {
      removal.change(copy);
      placing.change(copy, board);
      look.change(copy, board);
      const answer = change.change(copy, board);
      if (isRearranged) arranging.change(copy);
      return answer;
    },
  };
}

export const saveBoardTool = defineChange({
  name: 'save_board',
  title: 'Save a board',
  description: `Creates a board, or changes one that exists. A board is a picture that the user arranges: some of his concepts, and every connection between them, which it draws by itself. A concept is on a board at most once and can be on many. That is a graph. With \`type\` "drawing" the board is a drawing instead: shapes, words and arrows that need not be concepts, but can link to them. It is empty at first; draw on it with save_drawing, whose \`id\` and \`version\` are the \`drawingId\` and \`drawingVersion\` of the answer.

Without \`id\` it is a new board, which needs a name. List the concepts in \`nodes\` without x and y: they are arranged from top to bottom by the direction of their connections, so connect them first (save_connections). Leave out priority unless the user has said it. To create concepts, connections and the board together, use create_graph.

With \`id\`, only the fields that you send change. \`nodes\` puts more concepts on the board, below what is there, and moves or restyles those that you send with a place or look. Everything else stays where the user has put it: do not rearrange his boards unless he asks for it. \`arrange\` puts the whole board in order. \`hiddenConnectionIds\` are connections that this board does not draw. This list, topicIds, subpageIds and the description are replaced as a whole: read the board first (fetch), and send its \`version\` along.`,
  effect: 'changes',
  input: z.strictObject({ ...which, type: newBoardSchema.shape.type, ...fieldsOfChange.shape }),
  covers: [
    'POST /boards',
    'PATCH /boards/{id}',
    'POST /boards/{id}/nodes',
    'PATCH /boards/{id}/nodes',
    'DELETE /boards/{id}/nodes/{conceptId}',
  ],
  run({ editor, origin }, board) {
    const { load, change } = placed('', () =>
      saveOne(
        board,
        { fields: newBoardSchema, step: newBoard },
        { fields: fieldsOfChange, step: wholeChange },
      ),
    );
    return edit(editor, {
      load,
      change: (copy) => {
        const { id, version, type, name, drawingId } = change(copy);
        const what = drawingId
          ? {
              drawingId,
              // Somebody may have drawn on one that exists, so fetch says it.
              ...(!board.id && { drawingVersion: copy.found('drawings', drawingId).version }),
            }
          : { concepts: copy.list('boardNodes').length };
        return { id, version, type, name, ...what, url: origin + PATHS.board(id) };
      },
    });
  },
});

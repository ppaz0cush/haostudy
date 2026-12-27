import { z } from '@hono/zod-openapi';
import type { Id } from '@/domain';
import { newBoard } from '../../boards/boards';
import { newNodes } from '../../boards/nodes';
import { newBoardSchema } from '../../boards/schema';
import { newConcept } from '../../concepts/concepts';
import { newConceptSchema, type ConceptAnswer } from '../../concepts/schema';
import { listTitles } from '../../concepts/titles';
import { connect, loadToConnect } from '../../connections/connections';
import { newConnectionSchema } from '../../connections/schema';
import type { NewText } from '../../documents/schema';
import { ApiError } from '../../http/errors';
import { edit } from '../../shared/edit';
import { read } from '../../shared/read';
import { all } from '../../shared/selection';
import { requireRecord } from '../../shared/references';
import { ofRecord, placed, together, within, type Step } from '../../shared/steps';
import { PATHS } from '../addresses';
import { defineChange } from '../tool';
import { resolveNames } from './graph-names';
import { firstText, MOST_CHARACTERS, requireShortEnough, textFrom, withNotes } from './saving';

const MOST_CONCEPTS = 20;
const MOST_CONNECTIONS = 40;

const { title, description } = newConceptSchema.shape;

const input = z.strictObject({
  concepts: z
    .array(
      z.strictObject({
        key: z.string().trim().min(1).max(200).meta({
          description: 'A short name that you choose, so that connections can name the concept',
        }),
        title: title.optional().meta({
          description:
            'One to four words, as one says it: "Consumer group". A concept that has this title already is used again',
        }),
        id: z.string().optional().meta({
          description: 'Instead of a title: the id of a concept that exists, to use it again',
        }),
        description: description.meta({ description: 'What it is, in one or two sentences' }),
        markdown: firstText('Everything else that is worth knowing about it'),
        references: newConceptSchema.shape.references,
      }),
    )
    .min(1)
    .max(MOST_CONCEPTS)
    .meta({ description: 'New ones, and those that exist and belong to it' }),
  connections: z
    .array(
      z.strictObject({
        source: z.string().trim().min(1).meta({
          description: 'The key of a concept in this graph, or the id or title of any that exists',
        }),
        target: z.string().trim().min(1).meta({ description: 'Like source' }),
        kind: z.string().trim().min(1).optional().meta({
          description:
            'The name of a kind of connection, for example "uses", or its id. "related to" if you leave it out',
        }),
        label: newConnectionSchema.shape.label,
      }),
    )
    .max(MOST_CONNECTIONS)
    .meta({ description: 'New ones. Those that exist already are shown on the board anyway' }),
  newBoard: newBoardSchema.shape.name.optional().meta({
    description: 'The name of a new board that shows the graph. Either this or boardId is needed',
  }),
  boardId: z.string().optional().meta({
    description: 'A board that exists. The concepts are put below what is there, and nothing moves',
  }),
  topicIds: newConceptSchema.shape.topicIds.meta({
    description:
      'The topics of everything that is new here: the concepts and the board. A concept has no topicIds of its own',
  }),
});
type Graph = z.output<typeof input>;

export const createGraphTool = defineChange({
  name: 'create_graph',
  title: 'Create a graph',
  description: `Creates concepts, the connections between them and a board that shows all of it, in one step: everything or nothing. Use it when the user wants to have a subject as a graph, map or overview. At most ${MOST_CONCEPTS} concepts, ${MOST_CONNECTIONS} connections and ${MOST_CHARACTERS} characters in all texts together. For more, call it again with the boardId of the answer, where connections name the concepts from before by title or id, not by key. When everything is there, call save_board with \`arrange\`: it puts the whole board in order.

Before: call get_overview for the topics and the kinds of connections, and search for the subject, because concepts that exist are used again. They do not change, also not by a description or text that you send for them; the answer names them.

What makes a good graph:
- Usually 8 to 16 concepts. Each is one idea with a short title, a description of one or two sentences that explains it, and a text with what one has to know to talk about it: how it works, why, an example or code, and what goes wrong.
- Every connection is a sentence that is true when you read it aloud, source first: "Consumer" "part of" "Consumer group". Choose the kind that says most; "related to" says hardly anything. If none fits, add your own words as \`label\`.
- Every concept is connected, and only with what it really has to do with: about one and a half times as many connections as concepts.
- Write in the language of the user.

The board is arranged for you, from top to bottom by the direction of the connections. The answer has its \`url\`: give it to the user.`,
  effect: 'changes',
  input,
  covers: [],
  async run({ env, editor, origin }, graph) {
    if ((graph.newBoard === undefined) === (graph.boardId === undefined)) {
      throw new ApiError('bad_request', 'It needs either `newBoard` or `boardId`');
    }
    requireShortEnough(
      graph.concepts.flatMap((concept) => [concept.title, concept.description, concept.markdown]),
    );
    const [titles, { kinds }] = await Promise.all([
      listTitles(env.DB),
      read(env.DB, { kinds: all('relationshipTypes') }),
    ]);
    const { existing, connections } = resolveNames(
      graph.concepts,
      graph.connections,
      titles,
      kinds.map(({ value }) => value),
    );
    const named = new Set([
      ...existing.map((concept) => concept?.id),
      ...connections.flatMap(({ source, target }) => [source, target]),
    ]);
    const usedAgain = titles.filter(({ id }) => named.has(id));
    const usedIds = usedAgain.map(({ id }) => id);
    const notes = usedAgain.length > 0 ? [UNCHANGED] : [];
    const creation = together(
      graph.concepts.flatMap((concept, index) => {
        const place = `concepts.${index}`;
        if (existing[index]) return [];
        const document = textFrom(concept.markdown, `${place}.markdown`, notes);
        return [placed(place, () => creationOf(concept, graph, document))];
      }),
    );

    return edit(editor, {
      load: [
        ...creation.load,
        ...loadToConnect(
          usedIds,
          connections.map(({ kindId }) => kindId),
        ),
        ...boardWith(graph, usedIds).load,
      ],
      change(copy) {
        const created = creation.change(copy);
        const rest = [...created];
        const ids = existing.map((concept) => concept?.id ?? rest.shift()!.id);
        const idOf = (end: Id | number) => (typeof end === 'number' ? ids[end]! : end);
        const before = new Set(copy.list('relationships').map(({ id }) => id));
        const drawn = connections.map(({ source, target, kindId }, index) =>
          within(`connections.${index}`, () =>
            connect(copy, {
              sourceId: idOf(source),
              targetId: idOf(target),
              kindId,
              label: graph.connections[index]?.label,
            }),
          ),
        );
        const board = boardWith(graph, [...created.map(({ id }) => id), ...usedIds]).change(copy);
        const connectionIds = [...new Set(drawn)];
        const isOld = (id: Id) => before.has(id);
        const answer = {
          board: { ...board, url: origin + PATHS.board(board.id) },
          created: {
            concepts: created.map(({ id, version, title: name }) => ({ id, version, title: name })),
            connections: connectionIds.filter((id) => !isOld(id)).length,
          },
          usedAgain: {
            concepts: usedAgain.map(({ id, title: name, archivedAt }) => ({
              id,
              title: name,
              isArchived: archivedAt !== null,
            })),
            connections: connectionIds.filter(isOld).length,
          },
        };
        return withNotes(answer, notes);
      },
    });
  },
});

const UNCHANGED =
  'The concepts in usedAgain existed already and are as they were: nothing that you have sent for them was saved. To add something to one of them, use edit_text';

const creationOf = (
  { title: name = '', description: about = '', references }: Graph['concepts'][number],
  { topicIds = [] }: Graph,
  document: NewText | undefined,
): Step<ConceptAnswer> =>
  newConcept({
    title: name,
    description: about,
    topicIds,
    references,
    document,
  });

/** What it loads depends only on concepts that exist, so the new ones can be missing until they have an id. */
function boardWith(
  { newBoard: name = '', boardId, topicIds = [] }: Graph,
  conceptIds: readonly Id[],
): Step<{ id: Id; version?: string; name: string; isNew: boolean }> {
  const nodes = conceptIds.map((conceptId) => ({ conceptId }));
  if (boardId === undefined) {
    const { load, change } = newBoard({ name, topicIds, nodes });
    return {
      load,
      change: (copy) => {
        const board = change(copy);
        return { id: board.id, version: board.version, name: board.name, isNew: true };
      },
    };
  }
  const { load, change } = ofRecord(newNodes(boardId, nodes));
  return {
    load,
    change: (copy) => {
      change(copy);
      return { id: boardId, name: requireRecord(copy, 'boards', boardId).name, isNew: false };
    },
  };
}

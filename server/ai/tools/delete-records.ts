import { z } from '@hono/zod-openapi';
import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { removalOfBoards } from '../../boards/boards';
import { findOnlyHere } from '../../boards/only-here';
import { removalOfConcepts } from '../../concepts/concepts';
import { removalOfKinds } from '../../connections/removal';
import { ApiError } from '../../http/errors';
import { removalOfQuestions } from '../../questions/questions';
import { countTypes, describeDeletion, type Removal } from '../../shared/deletion';
import { edit } from '../../shared/edit';
import { NAMES, requireRecord } from '../../shared/references';
import { withIds } from '../../shared/selection';
import { within } from '../../shared/steps';
import { removalOfSubpages } from '../../subpages/subpages';
import { removalOfTemplates } from '../../templates/templates';
import { removalOfTopics } from '../../topics/topics';
import { removalOfViews } from '../../views/views';
import { urlOf } from '../addresses';
import { withShortTexts } from '../size';
import { defineChange } from '../tool';
import { ONLY_THE_USER_DRAWS } from './gone';
import { IN_THE_APP, ROOM_FOR_TITLE } from './preview-deletion';
import { MOST_AT_ONCE } from './saving';

/** In this order: what can go together with something else is deleted before it. */
const REMOVALS = {
  relationshipTypes: removalOfKinds,
  concepts: removalOfConcepts,
  questions: removalOfQuestions,
  boards: removalOfBoards,
  topics: removalOfTopics,
  // Before the subpages, which take theirs along.
  savedViews: removalOfViews,
  subpages: removalOfSubpages,
  templates: removalOfTemplates,
} satisfies Partial<Record<TableName, (ids: readonly Id[]) => Removal>>;
type Table = keyof typeof REMOVALS;
const TABLES = Object.keys(REMOVALS) as Table[];
const tableOf = (type: string) => TABLES.find((table) => NAMES[table] === type)!;

/** With its connections and places, a board with its concepts can be more than a program can bring back at once (`restore`). */
const MOST_RECORDS = 500;

/**
 * Which of these concepts are not only on these boards, and why each of them stays. One on the boards that would go as well, but that nobody has named,
 * counts as if it was elsewhere: it came to the board since, or the user wants to keep it, and it needs what it uses.
 */
async function findNeeded(db: D1Database, boardIds: readonly Id[], conceptIds: readonly Id[]) {
  const now = await findOnlyHere(db, boardIds);
  const known = new Set([...conceptIds, ...now.staying.map(({ id }) => id)]);
  const { going, staying } = now.going.every(({ id }) => known.has(id))
    ? now
    : await findOnlyHere(db, boardIds, known);
  const goes = new Set(going.map(({ id }) => id));
  const reasons = new Map(staying.map(({ id, because }) => [id, because]));
  const needed = new Map(
    conceptIds
      .filter((id) => !goes.has(id))
      .map((id) => [id, reasons.get(id) ?? ['it is on none of these boards']]),
  );
  // The first one, because whatever has changed since then is a reason to look again.
  return { since: now.since, needed };
}

export const deleteRecordsTool = defineChange({
  name: 'delete_records',
  title: 'Delete',
  description: `Puts up to ${MOST_AT_ONCE} things into the trash, all of them or none. Only for things that the user has named himself. If he leaves it to you which ones, as in "what I do not need", do not choose: show him a list, and delete after he has answered. This goes with it:
- a concept takes its text, its connections and its places on boards along; its questions stay
- a question takes its answer and all practice along
- a board: only the picture; its concepts and connections stay, unless he wants to delete those as well: see preview_deletion
- a topic: its concepts, questions and boards stay, without this topic
- a subpage takes the subpages in it along; what is on them stays
- a kind of connection: its connections stay, as "related to", the only kind that cannot be deleted. The main workspace and Draft share the kinds, so it goes in both, and the answer only counts the connections in this one
- a view: what it shows stays; the last one of a page cannot be deleted
- a template: the texts that were started with it stay
A single connection, and what is on a board, only the user takes away. To put a concept or question out of sight without deleting it, set \`archived\` with save_concepts or save_questions. Everything stays in the trash until the user empties it. He can restore it there, and so can you, with restore.`,
  effect: 'deletes',
  input: z.strictObject({
    records: z
      .array(
        z.strictObject({
          type: z
            .enum(
              TABLES.map((table) => NAMES[table]),
              {
                error: ({ input }) =>
                  input === NAMES.relationships ? ONLY_THE_USER_DRAWS : undefined,
              },
            )
            .meta({ description: 'What it is' }),
          id: z.string().meta({ description: 'Its id, from another answer' }),
        }),
      )
      .min(1)
      .max(MOST_AT_ONCE, {
        error: `At most ${MOST_AT_ONCE} at once. For a board with more concepts: ${IN_THE_APP}`,
      })
      .meta({ description: 'What to delete, in one step' }),
    keepNeeded: z.boolean().optional().meta({
      description:
        'true: for a board together with the concepts that are only on it. A concept in `records` then stays when something else needs it, also a concept that would go but is not in `records`, or when it is on none of these boards, and `stays` says why. Call preview_deletion before, and name the user each concept that would go',
    }),
  }),
  covers: [
    'DELETE /connection-kinds/{id}',
    'DELETE /concepts/{id}',
    'DELETE /questions/{id}',
    'DELETE /boards/{id}',
    'DELETE /topics/{id}',
    'DELETE /subpages/{id}',
    'DELETE /views/{id}',
    'DELETE /templates/{id}',
  ],
  run({ editor, origin, space }, { records, keepNeeded }) {
    const wanted = records.map(({ type, id }) => ({ table: tableOf(type), id }));
    const idsOf = (wantedTable: Table) => [
      ...new Set(wanted.flatMap(({ table, id }) => (table === wantedTable ? [id] : []))),
    ];
    if (keepNeeded && idsOf('boards').length === 0) {
      throw new ApiError(
        'bad_request',
        'keepNeeded: is only for a board together with its concepts, so `records` has to name the board as well',
      );
    }
    return edit(editor, async () => {
      const { since, needed } = keepNeeded
        ? await findNeeded(editor.db, idsOf('boards'), idsOf('concepts'))
        : { needed: new Map<Id, string[]>() };
      const removals = TABLES.flatMap((table) => {
        const ids = idsOf(table);
        if (ids.length === 0) return [];
        const { load, change } = REMOVALS[table](ids.filter((id) => !needed.has(id)));
        return [{ load: [withIds(table, ids), ...load], change }];
      });
      return {
        since,
        load: removals.flatMap(({ load }) => load),
        change: (copy) => {
          wanted.forEach(({ table, id }, index) =>
            within(`records.${index}`, () => requireRecord(copy, table, id)),
          );
          for (const { change } of removals) change(copy);
          const { deleted, changed } = describeDeletion(copy);
          const count = deleted.length + changed.length;
          if (keepNeeded && count > MOST_RECORDS) {
            throw new ApiError(
              'too_large',
              `Nothing was deleted: with all connections and places on boards these are ${count} records, and you could bring back only ${MOST_RECORDS} at once. ${IN_THE_APP}`,
            );
          }
          return {
            deleted: countTypes(deleted),
            changed: countTypes(changed),
            ...(keepNeeded && {
              stays: withShortTexts(
                [...needed].map(([id, because]) => ({
                  type: NAMES.concepts,
                  id,
                  title: copy.get('concepts', id)?.title,
                  because,
                })),
                ROOM_FOR_TITLE,
              ),
            }),
            note: 'Everything that was deleted is in the trash, where the user can restore it',
            url: urlOf({ origin, space }, '/trash'),
          };
        },
      };
    });
  },
});

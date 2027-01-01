import { env } from 'cloudflare:workers';
import type { RecordChange } from '@/contract';
import {
  addConceptToBoard,
  createBoard,
  createRelationship,
  BASES,
  type Id,
  type Space,
} from '@/domain';
import { createSession } from '../auth/sessions';
import { untilSaved } from '../shared/edit';
import { inSpace } from '../workspaces/spaces';
import { saveChanges } from '../workspaces/save';
import { describeCurrentWorkspace } from '../workspaces/workspaces';
import { createClient, type Client } from './client';
import { startSpace, startWorkspace } from './database';
import { changeAs } from './jobs';

/** The kind that every workspace with connections has. The app creates it when it opens one for the first time. */
const RELATED_TO: RecordChange = {
  table: 'relationshipTypes',
  id: 'rlt_related',
  value: {
    id: 'rlt_related',
    name: 'related to',
    inverseName: 'related to',
    directed: false,
    color: 'gray',
    line: 'dotted',
    order: 0,
    createdAt: '2026-01-02T03:04:05.678Z',
    updatedAt: '2026-01-02T03:04:05.678Z',
  },
};

/** What a program can do in one of the workspaces, and what only the user does there. */
async function programIn(space: Space, workspaceId: Id, client: Client) {
  const db = inSpace(env, space).DB;
  /** Saves records like the app does, for what a program cannot create. */
  const store = async (
    changes: readonly RecordChange[],
    lost: readonly RecordChange[] = [],
  ): Promise<void> => {
    const { revision, head } = (await describeCurrentWorkspace(db))!;
    const request = {
      since: { revision, head },
      batch: crypto.randomUUID(),
      changes: [...changes],
      lost: [...lost],
      late: false,
    };
    await saveChanges(db, workspaceId, request, 'browser');
  };
  // The other workspace may have it already, and then it comes from there first.
  if (space !== 'wiki') await untilSaved(() => store([RELATED_TO]));
  return {
    ...client,
    workspaceId,
    /** Creates something and says its id. */
    create: async (path: string, content: unknown): Promise<string> => {
      const answer = await client.ask<{ id: string }>('POST', path, content);
      if (answer.error) throw new Error(answer.error.message);
      return answer.id;
    },
    store,
    /** Only the user connects concepts and makes boards, in the app. Both say the id of what is new. */
    connect: (sourceId: Id, targetId: Id, typeId = RELATED_TO.id): Promise<Id> =>
      changeAs(null, (copy) => createRelationship(copy, { sourceId, targetId, typeId })!.id, db),
    makeBoard: (
      board: Parameters<typeof createBoard>[1],
      conceptIds: readonly Id[] = [],
    ): Promise<Id> =>
      changeAs(
        null,
        (copy) => {
          const { id } = createBoard(copy, board);
          conceptIds.forEach((conceptId, index) =>
            addConceptToBoard(copy, id, conceptId, { x: index * 300, y: 0 }),
          );
          return id;
        },
        db,
      ),
  };
}

/** A program that has nothing but a key, and a workspace without content for it. */
export async function startProgram(name = 'Copilot') {
  const { id } = await startWorkspace();
  const { token: key, session } = await createSession(env.DB, 'key', name);
  // As if it was made before there was a choice, because these keys can do the most.
  await env.DB.prepare("UPDATE sessions SET permission = 'before' WHERE id = ?1")
    .bind(session.id)
    .run();
  const startIn = async (space: Space) =>
    programIn(space, (await startSpace(space)).id, createClient({ key, base: BASES[space].api }));
  return {
    ...(await programIn('main', id, createClient({ key }))),
    session,
    /** The same program in another workspace, which has no content either. */
    startDraft: () => startIn('draft'),
    startWiki: () => startIn('wiki'),
    startTech: () => startIn('tech'),
    startLife: () => startIn('life'),
  };
}
export type Program = Awaited<ReturnType<typeof startProgram>>;

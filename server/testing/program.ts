import { env } from 'cloudflare:workers';
import type { RecordChange } from '@/contract';
import { addConceptToBoard, createBoard, createRelationship, type Id } from '@/domain';
import { createSession } from '../auth/sessions';
import { saveChanges } from '../workspaces/save';
import { describeCurrentWorkspace } from '../workspaces/workspaces';
import { createClient } from './client';
import { startWorkspace } from './database';
import { changeAs } from './jobs';

/** The kind that every workspace has. The app creates it when it opens a workspace for the first time. */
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

/** A program that has nothing but a key, and a workspace without content for it. */
export async function startProgram(name = 'Copilot') {
  const { id: workspaceId } = await startWorkspace();
  const { token, session } = await createSession(env.DB, 'key', name);
  // As if it was made before there was a choice, because these keys can do the most.
  await env.DB.prepare("UPDATE sessions SET permission = 'before' WHERE id = ?1")
    .bind(session.id)
    .run();
  const client = createClient({ key: token });
  /** Saves records like the app does, for what a program cannot create. */
  const store = async (
    changes: readonly RecordChange[],
    lost: readonly RecordChange[] = [],
  ): Promise<void> => {
    const { revision, head } = (await describeCurrentWorkspace(env.DB))!;
    const request = {
      since: { revision, head },
      batch: crypto.randomUUID(),
      changes: [...changes],
      lost: [...lost],
      late: false,
    };
    await saveChanges(env.DB, workspaceId, request, 'browser');
  };
  await store([RELATED_TO]);
  return {
    ...client,
    workspaceId,
    session,
    /** Creates something and says its id. */
    create: async (path: string, content: unknown): Promise<string> => {
      const answer = await client.ask<{ id: string }>('POST', path, content);
      if (answer.error) throw new Error(answer.error.message);
      return answer.id;
    },
    store,
    /** Only the user connects concepts and makes boards, in the app. Both say the id of what is new. */
    connect: (sourceId: Id, targetId: Id, typeId = RELATED_TO.id): Promise<Id> =>
      changeAs(null, (copy) => createRelationship(copy, { sourceId, targetId, typeId })!.id),
    makeBoard: (
      board: Parameters<typeof createBoard>[1],
      conceptIds: readonly Id[] = [],
    ): Promise<Id> =>
      changeAs(null, (copy) => {
        const { id } = createBoard(copy, board);
        conceptIds.forEach((conceptId, index) =>
          addConceptToBoard(copy, id, conceptId, { x: index * 300, y: 0 }),
        );
        return id;
      }),
  };
}
export type Program = Awaited<ReturnType<typeof startProgram>>;

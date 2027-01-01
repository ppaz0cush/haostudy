import { env } from 'cloudflare:workers';
import type { RecordChange } from '@/contract';
import {
  BASES,
  createRelationship,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  STARTING_RECORDS,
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

const RELATED_TO = FALLBACK_RELATIONSHIP_TYPE_ID;

/** Of what a workspace begins with, only what a test would not expect to have to make itself: one kind of line, and the types. */
function startingRecords(space: Space): RecordChange[] {
  const { relationshipTypes, fields, choices } = STARTING_RECORDS[space];
  const change = (table: RecordChange['table'], value: { id: Id }) =>
    ({
      table,
      id: value.id,
      value: { ...value },
    }) as RecordChange;
  return [
    ...relationshipTypes
      .filter(({ id }) => id === RELATED_TO)
      .map((one) => change('relationshipTypes', one)),
    ...fields.map((one) => change('fields', one)),
    ...choices.map((one) => change('choices', one)),
  ];
}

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
  await untilSaved(() => store(startingRecords(space)));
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
    /** Only the user makes lines, in the app. Says the id of the new one. */
    connect: (sourceId: Id, targetId: Id, typeId: Id = RELATED_TO): Promise<Id> =>
      changeAs(null, (copy) => createRelationship(copy, { sourceId, targetId, typeId })!.id, db),
  };
}

/** A program that has nothing but a key, and a workspace without content for it. */
export async function startProgram(name = 'Copilot') {
  const { id } = await startWorkspace();
  const { token: key, session } = await createSession(env.DB, 'key', name);
  const startIn = async (space: Space) =>
    programIn(space, (await startSpace(space)).id, createClient({ key, base: BASES[space].api }));
  return {
    ...(await programIn('tech', id, createClient({ key }))),
    session,
    /** The same program in another workspace, which has no content either. */
    startLife: () => startIn('life'),
  };
}
export type Program = Awaited<ReturnType<typeof startProgram>>;

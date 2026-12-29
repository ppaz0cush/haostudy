import type { Id } from '@/domain';
import { askAsProgram, runSql } from '../testing-server';
import { pickConfidence } from './records';
import { wordsIn } from './typed-words';
import type { World } from './world';

/** A program with a key works on the data at the same time, for example an agent. */
async function ask<T = object>(
  world: World,
  method: string,
  path: string,
  content?: object,
): Promise<T | null> {
  const { status, answer } = await askAsProgram(method, path, content);
  const isDone = status < 300;
  const words = [...wordsIn(content)];
  if (isDone) world.words.add(words, { writer: 'program', at: world.clock.now() });
  const result = isDone ? words.join(' ') : `refused (${status})`;
  if (method !== 'GET') world.log(`${method} ${path} ${result}`, 'program');
  return isDone ? (answer as T) : null;
}

const CURRENT = "(SELECT id FROM workspaces WHERE status = 'current')";

async function pickId({ random }: World, table: 'concepts' | 'questions'): Promise<Id | undefined> {
  const rows = await runSql(`SELECT id FROM ${table} WHERE workspace_id = ${CURRENT} ORDER BY id`);
  return random.pick(rows)?.id as Id | undefined;
}

export async function programAddsConcept(world: World): Promise<void> {
  const { words } = world;
  const text = `${words.invent('text')}\n\n${words.invent('text')}`;
  const concept = { title: words.invent('title'), document: { markdown: text } };
  const created = await ask<{ id: Id }>(world, 'POST', '/concepts', concept);
  if (created) world.noteAuthor(`doc_${created.id}`, 'program');
}

export async function programEditsConcept(world: World): Promise<void> {
  const id = await pickId(world, 'concepts');
  const { random, words } = world;
  const patch = random.pick([
    { title: words.invent('title') },
    { description: words.invent('description') },
  ]);
  if (id) await ask(world, 'PATCH', `/concepts/${id}`, patch);
}

export async function programDeletesConcept(world: World): Promise<void> {
  const id = await pickId(world, 'concepts');
  if (id) await ask(world, 'DELETE', `/concepts/${id}`);
}

export async function programAddsText(world: World): Promise<void> {
  const id = await pickId(world, 'concepts');
  if (!id) return;
  const text = { markdown: world.words.invent('text') };
  const document = await ask<{ id: Id }>(world, 'POST', `/documents/${id}/blocks`, text);
  if (document) world.noteAuthor(document.id, 'program');
}

export async function programEditsText(world: World): Promise<void> {
  const id = await pickId(world, 'concepts');
  if (!id) return;
  const { random, words } = world;
  const path = `/documents/${id}`;
  const text = await ask<{ id: Id; parts: { id: string }[] }>(world, 'GET', `${path}?format=parts`);
  const part = text && random.pick(text.parts);
  if (!part) return;
  await world.wait(random.below(200));
  const block = `${path}/blocks/${part.id}`;
  world.noteAuthor(text.id, 'program');
  const answer = random.chance(0.3)
    ? await ask<{ removed: object }>(world, 'DELETE', block)
    : await ask<{ removed: object }>(world, 'PUT', block, { markdown: words.invent('text') });
  // Going on with a text of its own leaves no version each time. What anybody else has written has to stay.
  const own = [...wordsIn(answer?.removed)].filter(
    (word) => words.originOf(word)?.writer === 'program',
  );
  words.release(own);
}

export async function programAddsReview(world: World): Promise<void> {
  const id = await pickId(world, 'questions');
  if (!id) return;
  const review = { confidence: pickConfidence(world.random) };
  await ask(world, 'POST', `/questions/${id}/reviews`, review);
}

export async function programRestoresFromTrash(world: World): Promise<void> {
  const steps = await runSql(
    `SELECT DISTINCT step_id AS id FROM changes WHERE workspace_id = ${CURRENT} AND kind = 'delete' ORDER BY id`,
  );
  const step = world.random.pick(steps);
  if (step) await ask(world, 'POST', `/trash/${String(step.id)}/restore`);
}

export async function programRestoresVersion(world: World): Promise<void> {
  const versions = await runSql(
    `SELECT record_id AS id, revision FROM content_versions
     WHERE workspace_id = ${CURRENT} AND table_name = 'documents' ORDER BY id, revision`,
  );
  const version = world.random.pick(versions);
  if (!version) return;
  const id = String(version.id);
  world.noteAuthor(id, 'program');
  await ask(world, 'POST', `/documents/${id}/restore`, { revision: version.revision });
}

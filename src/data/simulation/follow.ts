import { runSql } from '../testing-server';
import { findJournals, findUnsavedFiles, TABLES, unpack } from './whereabouts';
import { listsOf, type World } from './world';

/** Adds a line to the history whenever a word or an id is in other places than before. So one can see how it got lost. */
export function follow(world: World, word: string): () => Promise<void> {
  let known = '';
  return async () => {
    const places = (await findPlaces(word, world)).join(', ');
    if (places !== known) world.log(`  ${word} is in: ${places || 'no place any more'}`);
    known = places;
  };
}

async function findPlaces(word: string, { tabs, computers }: World): Promise<string[]> {
  const holds = (value: unknown) => JSON.stringify(value).includes(word);
  const tables = await Promise.all(
    [...TABLES, 'attachments'].map(async (table) => {
      const rows = await runSql(
        `SELECT t.*, w.status FROM ${table} t JOIN workspaces w ON w.id = t.workspace_id`,
      );
      return rows.filter(holds).map(({ status }) => `${table} (${status as string})`);
    }),
  );
  const changes = await runSql(
    `SELECT 'history ' || revision || ' (' || kind || ')' AS place, before FROM changes`,
  );
  const versions = await runSql(
    `SELECT 'version ' || revision || ' of ' || record_id AS place, record FROM content_versions`,
  );
  const files = await Promise.all(
    computers().map(async (computer) => ({ computer, unsaved: await findUnsavedFiles(computer) })),
  );
  return [
    ...tables.flat(),
    ...changes.filter(holds).map(({ place }) => place as string),
    ...versions.filter(({ record }) => holds(unpack(record))).map(({ place }) => place as string),
    ...computers()
      .filter(({ storage }) => holds(findJournals(storage)))
      .map(({ number }) => `journal on computer ${number}`),
    ...files
      .filter(({ unsaved }) => unsaved.some(({ id, file }) => holds([id, file.name])))
      .map(({ computer }) => `unsaved files on computer ${computer.number}`),
    ...tabs.flatMap(({ name, app }) => {
      return [
        ...(holds(listsOf(app)) ? [`${name}: shown`] : []),
        ...app.persistence
          .pending()
          .filter(holds)
          .map(
            ({ table, id, value }) =>
              `${name}: unsaved ${value ? 'change' : 'deletion'} of ${table} ${id}`,
          ),
      ];
    }),
  ];
}

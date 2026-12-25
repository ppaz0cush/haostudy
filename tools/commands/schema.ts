import { plural } from '@/shared/lib/format';
import { Refusal, type Command } from '../command.ts';
import { PLACES, withSource } from '../places.ts';
import { describeSchema } from '../stored/schema.ts';
import { formatTable } from '../text.ts';

export const schema: Command = {
  name: 'schema',
  usage: '[table]',
  summary: 'What the tables are for; with the name of a table, all of its columns',
  help: `  --from <place>      Which database

${PLACES}`,
  options: { from: { type: 'string' } },
  run: ({ words: [name], option }) =>
    withSource(option('from'), async ({ db, description }) => {
      const all = describeSchema(db);
      const tables = name ? all.filter(({ table }) => table === name) : all;
      if (tables.length === 0) throw new Refusal(`There is no table “${name}” in ${description}.`);
      const text = name
        ? tables
            .map(({ about, sql, indexes, rows }) =>
              [about, `${sql};`, ...indexes.map((it) => `${it};`), plural(rows, 'row')]
                .filter(Boolean)
                .join('\n\n'),
            )
            .join('\n')
        : formatTable(
            ['Table', 'Rows', 'What it is for'],
            tables.map(({ table, rows, about }) => [table, rows, about]),
          );
      return { isFine: true, text, data: { tables } };
    }),
};

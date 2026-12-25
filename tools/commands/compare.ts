import { Refusal, type Command } from '../command.ts';
import { compare as compareSources, type Comparison } from '../stored/compare.ts';
import { PLACES, withSource } from '../stored/open.ts';
import { count, formatTable } from '../text.ts';

export const compare: Command = {
  name: 'compare',
  usage: '<before> <after>',
  summary: 'Whether two databases or backups contain the same',
  help: `Compares every row, every value, the order of every list and the content of every file. What a newer version has
added, such as an empty table, is mentioned, but is no difference.

  --content           Only the present data, without history, kept data and settings. For the same data on two servers

${PLACES}`,
  options: { content: { type: 'boolean' } },
  async run({ words: [before, after], has }) {
    if (!before || !after) throw new Refusal('Name two places: compare <before> <after>');
    return withSource(before, (old) =>
      withSource(after, async (present) => {
        const result = await compareSources(
          old,
          present,
          has('content') ? 'content' : 'everything',
        );
        return {
          isFine: result.isSame,
          text: `Before: ${old.description}\nAfter:  ${present.description}\n\n${describeComparison(result)}`,
          data: result,
        };
      }),
    );
  },
};

const SHOWN_ROWS = 20;

const list = (title: string, items: readonly string[]): string[] =>
  items.length === 0
    ? []
    : [
        `${title}:\n${items
          .slice(0, SHOWN_ROWS)
          .map((item) => `  ${item}`)
          .join(
            '\n',
          )}${items.length > SHOWN_ROWS ? `\n  … and ${items.length - SHOWN_ROWS} more (--json shows all)` : ''}`,
      ];

export function describeComparison(result: Comparison): string {
  const { isSame, tables, files, newTables, newColumns } = result;
  const total = tables.reduce((sum, { before }) => sum + before, 0);
  if (isSame) {
    return [
      `The same: ${count(total, 'row')} in ${count(tables.length, 'table')} and ${count(files.checked, 'file')}.`,
      ...list('New in this version', [...newTables, ...newColumns]),
    ].join('\n');
  }
  const different = tables.filter(
    ({ missing, added, changed }) => missing.length + added.length + changed.length > 0,
  );
  return [
    'NOT the same.',
    ...(different.length > 0
      ? [
          formatTable(
            ['Table', 'Before', 'After', 'Missing', 'Added', 'Changed'],
            different.map(({ table, before, after, missing, added, changed }) => [
              table,
              before,
              after,
              missing.length,
              added.length,
              changed.length,
            ]),
          ),
        ]
      : []),
    ...different.flatMap(({ table, missing, added, changed }) => [
      ...list(`Missing in ${table}`, missing),
      ...list(`Added to ${table}`, added),
      ...list(
        `Changed in ${table}`,
        changed.map(({ row, columns }) => `${row}: ${columns.join(', ')}`),
      ),
    ]),
    ...list('Missing files', files.missing),
    ...list('Damaged files', files.damaged),
  ].join('\n\n');
}

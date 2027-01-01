import { plural } from '@/shared/lib/format';
import { formatTable } from '../text.ts';
import type { Comparison } from './compare.ts';
import type { Finding } from './integrity.ts';

const SHOWN_ITEMS = 10;

export function describeFindings(findings: readonly Finding[], isComplete = false): string {
  const problems = findings.filter(({ isProblem }) => isProblem).length;
  const lists = findings.map(({ isProblem, title, items }) => {
    const shown = isComplete ? items : items.slice(0, SHOWN_ITEMS);
    const rest = items.length - shown.length;
    return `${isProblem ? 'PROBLEM' : 'Note'}: ${title} (${items.length})
${shown.map((item) => `  ${item}`).join('\n')}${rest > 0 ? `\n  … and ${rest} more (--all)` : ''}`;
  });
  const conclusion =
    problems === 0
      ? 'No problems found.'
      : `${plural(problems, 'problem')} found. Nothing was changed.`;
  return [...lists, conclusion].join('\n\n');
}

const SHOWN_ROWS = 20;
const WITHOUT_FILES = 'The files were not compared, because one of them is only a database.';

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
      `The same: ${plural(total, 'row')} in ${plural(tables.length, 'table')}${files ? ` and ${plural(files.checked, 'file')}` : ''}.`,
      ...(files ? [] : [WITHOUT_FILES]),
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
    ...list('Missing files', files?.missing ?? []),
    ...list('Damaged files', files?.damaged ?? []),
    ...(files ? [] : [WITHOUT_FILES]),
  ].join('\n\n');
}

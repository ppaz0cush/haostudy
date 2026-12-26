import { formatSize, plural } from '@/shared/lib/format';
import type { Command } from '../command.ts';
import { PLACES, withSource } from '../places.ts';
import { readStatistics } from '../stored/statistics.ts';
import { formatTable } from '../text.ts';

export const stats: Command = {
  name: 'stats',
  summary: 'How much is stored, the largest records, and how close the limits are',
  help: `  --from <place>      What to measure

${PLACES}`,
  options: { from: { type: 'string' } },
  run: ({ option }) =>
    withSource(
      option('from'),
      async (source) => {
        const statistics = readStatistics(source.db);
        const { tables, largest, limits, files } = statistics;
        const text = [
          source.description,
          formatTable(
            ['Table', 'Rows', 'Size'],
            tables
              .toSorted((a, b) => b.bytes - a.bytes)
              .map(({ table, rows, bytes }) => [table, rows, formatSize(bytes)]),
          ),
          `Largest records\n${formatTable(
            ['Table', 'Id', 'Size', 'Belongs to'],
            largest.map(({ table, id, bytes, name }) => [table, id, formatSize(bytes), name]),
          )}`,
          `Free plan of Cloudflare (${plural(files.count, 'file')})\n${formatTable(
            ['What', 'Used', 'Limit', 'Share'],
            limits.map(({ name, used, limit }) => [
              name,
              formatSize(used),
              formatSize(limit),
              `${((used / limit) * 100).toFixed(1)} %`,
            ]),
          )}`,
        ].join('\n\n');
        return { isFine: limits.every(({ used, limit }) => used < limit), text, data: statistics };
      },
      { asPresent: true },
    ),
};

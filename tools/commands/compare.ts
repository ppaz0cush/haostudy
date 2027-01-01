import { Refusal, type Command } from '../command.ts';
import { compare as compareSources, spacesIn } from '../stored/compare.ts';
import { describeComparison } from '../stored/describe.ts';
import { PLACES, withSource } from '../places.ts';

export const compare: Command = {
  name: 'compare',
  usage: '<before> <after>',
  summary: 'Whether two databases or backups contain the same',
  help: `Compares every row, every value, the order of every list and the content of every file. What a newer version has
added, such as an empty table, is mentioned, but is no difference.

  --content           Only the present data of every workspace, without history, kept data and settings. For the same data
                      on two servers. Always so when one of them has nothing else, such as what Settings downloads. That is
                      only the main workspace, and the others are not compared then

${PLACES}`,
  options: { content: { type: 'boolean' } },
  async run({ words: [before, after], has }) {
    if (!before || !after) throw new Refusal('Name two places: compare <before> <after>');
    return withSource(before, (old) =>
      withSource(after, async (present) => {
        const isPartial = has('content') || [old, present].some((it) => it.contains === 'content');
        const what =
          spacesIn(old, present).length > 1
            ? 'Only the present data is compared.'
            : 'Only the present data of the main workspace is compared, because one of them has nothing else. This says nothing about Draft, the Wiki, Tech and Life.';
        const result = await compareSources(old, present, isPartial ? 'content' : 'everything');
        return {
          isFine: result.isSame,
          text: `Before: ${old.description}\nAfter:  ${present.description}\n${isPartial ? `${what}\n` : ''}\n${describeComparison(result)}`,
          data: result,
        };
      }),
    );
  },
};

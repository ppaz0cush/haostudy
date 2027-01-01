import { Refusal, type Command } from '../command.ts';
import { compare as compareSources, sharedSpaces } from '../stored/compare.ts';
import { describeComparison } from '../stored/describe.ts';
import { PLACES, withSource } from '../places.ts';

export const compare: Command = {
  name: 'compare',
  usage: '<before> <after>',
  summary: 'Whether two databases or backups contain the same',
  help: `Compares every row, every value, the order of every list and the content of every file. What a newer version has
added, such as an empty table, is mentioned, but is no difference.

  --content           Only the present data, without history, kept data and settings. For the same data on two servers.
                      Always so when one of them has nothing else, such as what Settings downloads

${PLACES}`,
  options: { content: { type: 'boolean' } },
  async run({ words: [before, after], has }) {
    if (!before || !after) throw new Refusal('Name two places: compare <before> <after>');
    return withSource(before, (old) =>
      withSource(after, async (present) => {
        const spaces = sharedSpaces(old, present);
        if (spaces.length === 0)
          throw new Refusal('One of them is from Tech, the other from Life.');
        const isPartial = has('content') || [old, present].some((it) => it.contains === 'content');
        const result = await compareSources(old, present, isPartial ? 'content' : 'everything');
        return {
          isFine: result.isSame,
          text: `Before: ${old.description}\nAfter:  ${present.description}\n${isPartial ? `Only the present data is compared, in: ${spaces.join(', ')}\n` : ''}\n${describeComparison(result)}`,
          data: result,
        };
      }),
    );
  },
};

import type { Command } from '../command.ts';
import { describeFindings } from '../stored/describe.ts';
import { checkIntegrity } from '../stored/integrity.ts';
import { PLACES, withSource } from '../places.ts';

const FROM = { from: { type: 'string' } } as const;

export const integrity: Command = {
  name: 'integrity',
  summary: 'Looks for damage, missing files, broken references and unused content',
  help: `Reads everything, including the content of every file, and changes nothing. A problem is something that is damaged or
missing. A note is only worth knowing, for example a document that belongs to nothing any more.

  --from <place>      What to check
  --all               Every entry of long lists

${PLACES}`,
  options: { ...FROM, all: { type: 'boolean' } },
  run: ({ option, has }) =>
    withSource(
      option('from'),
      async (source) => {
        const findings = await checkIntegrity(source);
        const problems = findings.filter(({ isProblem }) => isProblem);
        return {
          isFine: problems.length === 0,
          text: `${source.description}\n\n${describeFindings(findings, has('all'))}`,
          data: { findings },
        };
      },
      { asPresent: true },
    ),
};

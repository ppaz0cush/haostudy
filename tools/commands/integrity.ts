import type { Command } from '../command.ts';
import { checkIntegrity, type Finding } from '../stored/integrity.ts';
import { PLACES, withSource } from '../stored/open.ts';
import { count } from '../text.ts';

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
    withSource(option('from'), async (source) => {
      const findings = await checkIntegrity(source);
      const problems = findings.filter(({ isProblem }) => isProblem);
      return {
        isFine: problems.length === 0,
        text: `${source.description}\n\n${describeFindings(findings, has('all'))}`,
        data: { findings },
      };
    }),
};

const SHOWN_ITEMS = 10;

function describeFindings(findings: readonly Finding[], isComplete = false): string {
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
      : `${count(problems, 'problem')} found. Nothing was changed.`;
  return [...lists, conclusion].join('\n\n');
}

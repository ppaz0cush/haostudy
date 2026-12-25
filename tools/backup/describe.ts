import { plural } from '@/shared/lib/format';
import { describeFindings } from '../stored/describe.ts';
import type { Finding } from '../stored/integrity.ts';
import { NEWER, type Verification } from './verify.ts';

const isProblem = (finding: Finding): boolean => finding.isProblem;

/** Whether nothing is wrong, neither with the backup nor with the data in it. */
export const isGood = ({ problems, findings }: Verification): boolean =>
  problems.length === 0 && !findings.some(isProblem);

export function describeVerification(verification: Verification): string {
  const { manifest, passed, problems, notes, findings } = verification;
  return [
    ...(manifest
      ? [
          `Made on ${manifest.createdAt} from ${manifest.source}, with version ${manifest.commit}. It contains ${describeCounts(manifest.counts)}.`,
        ]
      : ['This is what Settings downloads: the present data without earlier versions.']),
    ...(passed.length > 0 ? [passed.map((title) => `OK       ${title}`).join('\n')] : []),
    ...(problems.length > 0 ? [problems.map((problem) => `PROBLEM  ${problem}`).join('\n')] : []),
    ...(notes.length > 0 ? [notes.map((note) => `Note: ${note}`).join('\n')] : []),
    ...(findings.length > 0 ? [`The data in it:\n\n${describeFindings(findings)}`] : []),
    describeResult(verification),
  ].join('\n\n');
}

function describeResult({ problems, findings }: Verification): string {
  if (problems.some((problem) => problem.includes(NEWER))) {
    return 'This version of the app cannot restore the backup. Use the one that made it.';
  }
  if (problems.length > 0) return 'The backup is DAMAGED or incomplete.';
  return findings.some(isProblem)
    ? 'The backup is good. The problems are in the data that it was made from.'
    : 'The backup is good: it was restored on trial, and everything came back the same.';
}

/** What the user knows by name. */
export const describeCounts = (counts: Readonly<Record<string, number>>): string =>
  (
    [
      ['concepts', 'concept'],
      ['questions', 'question'],
      ['documents', 'document'],
      ['drawings', 'drawing'],
      ['boards', 'board'],
      ['files', 'file'],
      ['content_versions', 'earlier version'],
    ] as const
  )
    .map(([table, noun]) => plural(counts[table] ?? 0, noun))
    .join(', ');

import type { Preprocessor } from 'knip';
import { compareWithPlan, NOT_YET } from '../tests/not-yet.ts';

/** What knip calls it when something is exported and nobody imports it. */
const KINDS = ['exports', 'types'] as const;

/** For `npm run unused`: leaves out what `NOT_YET` names, because whoever needs it comes later, and fails when somebody needs it already. */
const withoutPlanned: Preprocessor = (found) => {
  const { issues, counters } = found;
  const unused = KINDS.flatMap((kind) =>
    Object.values(issues[kind]).flatMap((inFile) => Object.keys(inFile)),
  );
  const { finished } = compareWithPlan('unused', unused);
  if (finished.length > 0) {
    throw new Error(
      `Somebody uses ${finished.join(', ')} now. Take that out of NOT_YET (tests/not-yet.ts)`,
    );
  }
  for (const kind of KINDS) {
    for (const inFile of Object.values(issues[kind])) {
      for (const name of Object.keys(inFile)) {
        if (!(name in NOT_YET.unused)) continue;
        delete inFile[name];
        counters[kind]--;
      }
    }
  }
  return found;
};

export default withoutPlanned;

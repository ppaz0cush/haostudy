import {
  ASKS_ABOUT_ID,
  conceptOfLink,
  createRelationship,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  type DocBlock,
  type Id,
} from '@/domain';
import { ApiError } from '../http/errors';
import { touches } from '../lines/lines';
import { NAMES } from '../shared/references';
import { select, withIds, type Selection } from '../shared/selection';
import type { WorkingCopy } from '../shared/working-copy';
import { whyNever } from '../workspaces/spaces';
import type { SentBlock } from './schema';

export const QUESTION_BLOCK = 'question';

/** The block that shows a concept as a question about the one whose page it is on. */
export const questionBlock = (id: Id): SentBlock => ({
  type: QUESTION_BLOCK,
  props: { href: `/concepts/${id}` },
});

const addressesIn = (blocks: readonly SentBlock[]): string[] =>
  blocks.flatMap(({ type, props, children = [] }) => [
    ...(type === QUESTION_BLOCK ? [String(props?.['href'] ?? '')] : []),
    ...addressesIn(children),
  ]);

/** What `askAbout` needs to know about the questions in blocks that somebody has sent. */
export function loadQuestions(sent: readonly SentBlock[]): Selection[] {
  const ids = addressesIn(sent).flatMap((address) => conceptOfLink(address) ?? []);
  if (ids.length === 0) return [];
  return [
    withIds('concepts', ids),
    withIds('relationshipTypes', [ASKS_ABOUT_ID, FALLBACK_RELATIONSHIP_TYPE_ID]),
    select('relationships', touches(ids)),
  ];
}

/** As in the app: whoever puts a question on a page connects both, and nothing happens to the line when the block goes. */
export function askAbout(
  copy: WorkingCopy,
  pageOf: Id,
  before: readonly DocBlock[],
  after: readonly DocBlock[],
): void {
  const earlier = addressesIn(before);
  const known = new Set<string | null>([...earlier, ...earlier.map(conceptOfLink)]);
  for (const address of new Set(addressesIn(after))) {
    const id = conceptOfLink(address);
    // One that was deleted since may stay, and so may a block that leads nowhere for another reason.
    if (known.has(address) || (id !== null && known.has(id))) continue;
    const never = whyNever(copy.space, 'practiceResults');
    if (never) throw new ApiError('bad_request', never);
    if (id === null || !copy.get('concepts', id)) {
      throw new ApiError(
        'inconsistent',
        `A block of the type "question" shows a concept that exists, with its address as \`href\`: /concepts/<id>. "${address}" is none. First make a ${NAMES.concepts} of the type "question", with the question as its name and the answer as its page`,
      );
    }
    if (id === pageOf) {
      throw new ApiError('bad_request', 'A concept cannot be a question about itself');
    }
    createRelationship(copy, { sourceId: id, targetId: pageOf, typeId: ASKS_ABOUT_ID });
  }
}

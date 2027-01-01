import type { EntityState } from '@/data';
import { onOneLine, TEMPLATE_TYPE_ID, type Concept, type Id } from '@/domain';
import { memoizeLatest } from '@/shared/lib/memoize';

/** What a page can start with: a concept of the type “template”. */
export interface StartingText extends Pick<Concept, 'id' | 'documentId' | 'topicIds'> {
  name: string;
}

const templatesAmong = memoizeLatest((concepts: ReadonlyMap<Id, Concept>) =>
  [...concepts.values()]
    .filter(({ typeId }) => typeId === TEMPLATE_TYPE_ID)
    .map(({ id, title, documentId, topicIds }): StartingText => ({
      id,
      name: onOneLine(title),
      documentId,
      topicIds,
    }))
    .toSorted((a, b) => a.name.localeCompare(b.name)),
);

export const selectStartingTexts = (state: EntityState): readonly StartingText[] =>
  templatesAmong(state.concepts);

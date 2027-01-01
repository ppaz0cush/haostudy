import { selectTemplates, type EntityState } from '@/data';
import { onOneLine, TEMPLATE_TYPE_ID, type Concept, type Id, type Template } from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import { memoizeLatest } from '@/shared/lib/memoize';

/** What a text can start with. */
export type StartingText = Pick<Template, 'id' | 'name' | 'documentId' | 'topicIds'>;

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

/** In Tech and Life, a template is a concept of this type. */
export const selectStartingTexts = (state: EntityState): readonly StartingText[] =>
  IS_NEW ? templatesAmong(state.concepts) : selectTemplates(state);

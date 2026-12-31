import { boardScope, createNewConcept, transact, useEntities } from '@/data';
import { isSameName, type Board, type Concept, type Id } from '@/domain';
import { noteJustCreated } from '@/features/knowledge';
import { routes } from '@/navigation';
import { HAS_QUESTIONS } from '@/shared/config/space';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker, type Option } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';

interface LinkPickerOptions {
  onChosen: (link: string) => void;
  /** It has no text yet, so the user goes on there. */
  onCreated: (link: string) => void;
}

/** Where something is drawn: a new concept gets the first topic, and belongs to this history. */
export interface DrawnIn {
  topicIds: readonly Id[];
  scope: string;
}
export const onBoard = ({ id, topicIds }: Board): DrawnIn => ({ topicIds, scope: boardScope(id) });

/** Creates a concept for something that is drawn. Returns the link to it. */
export function createLinkedConcept({ topicIds, scope }: DrawnIn, title: string): string {
  const { id } = transact({ label: `Create “${title}”`, scope }, (tx) =>
    createNewConcept(tx, { title, topicIds: topicIds.slice(0, 1) }),
  );
  noteJustCreated(id);
  return routes.concept(id);
}

/** The concept that has this name already, so that nobody creates it twice. */
export const conceptNamed = (
  concepts: ReadonlyMap<Id, Concept>,
  words: string,
): Concept | undefined =>
  words
    ? [...concepts.values()].find(
        ({ title, archivedAt }) => archivedAt === null && isSameName(title, words),
      )
    : undefined;

/** Finds the concept or question that something drawn leads to, or creates a concept. */
export function openLinkPicker(
  anchor: PopupAnchor,
  place: DrawnIn,
  words: string,
  options: LinkPickerOptions,
): void {
  openPopover(anchor, (close) => (
    <LinkPicker place={place} words={words} onDone={close} {...options} />
  ));
}

function LinkPicker({
  place,
  words,
  onDone,
  onChosen,
  onCreated,
}: LinkPickerOptions & { place: DrawnIn; words: string; onDone: () => void }) {
  const { concepts, questions, topics } = useEntities();
  const topicOf = (ids: readonly Id[]) => {
    const topic = topics.get(ids[0] ?? '');
    return { tone: topic?.color, hint: topic?.name };
  };
  const likely = conceptNamed(concepts, words);
  const options: Option[] = [
    ...[...concepts.values()]
      .filter(({ archivedAt }) => archivedAt === null)
      .toSorted((a, b) => Number(b === likely) - Number(a === likely))
      .map(({ id, title, topicIds }) => ({
        value: routes.concept(id),
        label: title,
        ...topicOf(topicIds),
      })),
    ...[...questions.values()]
      .filter(({ archivedAt }) => archivedAt === null)
      .map(({ id, title }) => ({ value: routes.question(id), label: title, hint: 'Question' })),
  ];
  return (
    <OptionPicker
      label={HAS_QUESTIONS ? 'Concepts and questions' : 'Concepts'}
      placeholder={
        HAS_QUESTIONS
          ? 'Find a concept or question, or name a new concept…'
          : 'Find a concept, or name a new one…'
      }
      multiple={false}
      options={options}
      value={[]}
      onChange={([link]) => link && onChosen(link)}
      onCreate={(title) => onCreated(createLinkedConcept(place, title))}
      onDone={onDone}
    />
  );
}

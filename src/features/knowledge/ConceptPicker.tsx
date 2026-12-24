import { transact, useEntities } from '@/data';
import { createConcept, type Id } from '@/domain';
import { useLive, type Live } from '@/shared/lib/live';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';

interface ConceptPickerProps {
  value: Live<readonly Id[]>;
  onChange: (value: Id[]) => void;
  /** Filters only choose among existing concepts. */
  canCreate?: boolean;
  /** Topics of concepts that are created here. */
  topicIds?: readonly Id[];
}

/** Chooses several concepts, e.g. the knowledge a question is about. */
export function openConceptPicker(
  anchor: PopupAnchor,
  value: Live<readonly Id[]>,
  onChange: (value: Id[]) => void,
  options: Pick<ConceptPickerProps, 'canCreate' | 'topicIds'> = {},
): void {
  openPopover(anchor, () => <ConceptPicker value={value} onChange={onChange} {...options} />);
}

function ConceptPicker({ value, onChange, canCreate = true, topicIds }: ConceptPickerProps) {
  const chosen = useLive(value);
  const concepts = useEntities((state) => state.concepts);
  const topics = useEntities((state) => state.topics);
  return (
    <OptionPicker
      label="Concepts"
      placeholder={canCreate ? 'Find or create a concept…' : 'Find a concept…'}
      options={[...concepts.values()]
        .filter((concept) => concept.archivedAt === null || chosen.includes(concept.id))
        .map((concept) => {
          const topic = topics.get(concept.topicIds[0] ?? '');
          return { value: concept.id, label: concept.title, tone: topic?.color, hint: topic?.name };
        })}
      value={chosen}
      onChange={onChange}
      onCreate={
        canCreate
          ? (title) => {
              const concept = transact({ label: 'Create concept' }, (tx) =>
                createConcept(tx, { title, topicIds }),
              );
              onChange([...chosen, concept.id]);
            }
          : undefined
      }
    />
  );
}

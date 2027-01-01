import { useEntities } from '@/data';
import { isSameName, onOneLine, type Id } from '@/domain';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';

interface PickerOptions {
  /** What is written on the node. Concepts that are called like this come first. */
  words: string;
  onChosen: (conceptId: Id) => void;
  /** Offers to make one with the name that was typed. */
  onNew: (title: string) => void;
}

/** Finds the concept that a node points to. Several with the same name are all there, with their topics. */
export function openConceptPicker(anchor: PopupAnchor, options: PickerOptions): void {
  openPopover(anchor, (close) => <ConceptPicker {...options} onDone={close} />);
}

function ConceptPicker({ words, onChosen, onNew, onDone }: PickerOptions & { onDone: () => void }) {
  const concepts = useEntities((state) => state.concepts);
  const topics = useEntities((state) => state.topics);
  const isLikely = ({ title }: { title: string }) =>
    words.trim() !== '' && isSameName(title, words);
  const options = [...concepts.values()]
    .toSorted((a, b) => Number(isLikely(b)) - Number(isLikely(a)))
    .map(({ id, title, topicIds }) => {
      const own = topicIds.flatMap((topicId) => topics.get(topicId) ?? []);
      return {
        value: id,
        label: onOneLine(title) || 'Untitled',
        ...(own[0] && { tone: own[0].color }),
        hint: own.map(({ name }) => name).join(', '),
      };
    });
  return (
    <OptionPicker
      label="Concepts"
      placeholder="Find a concept, or name a new one…"
      multiple={false}
      options={options}
      value={[]}
      onChange={([id]) => id && onChosen(id)}
      onCreate={onNew}
      onDone={onDone}
    />
  );
}

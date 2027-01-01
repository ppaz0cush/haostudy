import { useEntities } from '@/data';
import { onOneLine, type Id } from '@/domain';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';

interface PickerOptions {
  /** What is written on the node, or the words of a text, with all of its lines. The concept that is called so comes first, or making it. */
  words: string;
  /** Where it points to already. */
  conceptId?: Id | null;
  onChosen: (conceptId: Id) => void;
  /** Gets a name that no concept has. Null when a new one cannot be made, because nobody knows on whose page this is. */
  onNew: ((title: string) => void) | null;
  /** Back to where he was, such as the note from which this was opened. */
  onEscape?: () => void;
}

/** “Point to a concept”, for a node as well as for words: one that exists, or a new one. */
export function openConceptPicker(anchor: PopupAnchor, options: PickerOptions): void {
  openPopover(anchor, (close) => <ConceptPicker {...options} onDone={close} />);
}

function ConceptPicker({
  words,
  conceptId,
  onChosen,
  onNew,
  onEscape,
  onDone,
}: PickerOptions & { onDone: () => void }) {
  const concepts = useEntities((state) => state.concepts);
  const topics = useEntities((state) => state.topics);
  const options = [...concepts.values()].map(({ id, title, otherNames, topicIds }) => {
    const own = topicIds.flatMap((topicId) => topics.get(topicId) ?? []);
    return {
      value: id,
      label: onOneLine(title) || 'Untitled',
      otherNames,
      ...(own[0] && { tone: own[0].color }),
      hint: own.map(({ name }) => name).join(', '),
    };
  });
  return (
    <div
      role="presentation"
      onKeyDownCapture={({ key, nativeEvent }) => {
        // Once the list has closed and given the keyboard back.
        if (key === 'Escape' && !nativeEvent.isComposing && onEscape) setTimeout(onEscape);
      }}
    >
      <OptionPicker
        label="Concepts"
        placeholder={onNew ? 'Find a concept, or name a new one…' : 'Find a concept…'}
        multiple={false}
        words={words}
        options={options}
        value={conceptId ? [conceptId] : []}
        onChange={([id]) => id && onChosen(id)}
        {...(onNew && { onCreate: onNew })}
        createLabel="New concept"
        onDone={onDone}
      />
    </div>
  );
}

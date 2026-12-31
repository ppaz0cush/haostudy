import { useState } from 'react';
import { routes } from '@/navigation';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import type { Related } from './knowledge';

/** Chooses from what a concept is connected with. Each of them becomes a branch at once, and the list stays open for more. */
export function openRelated(
  anchor: PopupAnchor,
  related: readonly Related[],
  onAdd: (link: string, title: string) => void,
): void {
  openPopover(anchor, (close) => <RelatedPicker related={related} onAdd={onAdd} onDone={close} />);
}

function RelatedPicker({
  related,
  onAdd,
  onDone,
}: {
  related: readonly Related[];
  onAdd: (link: string, title: string) => void;
  onDone: () => void;
}) {
  const [added, setAdded] = useState<readonly string[]>([]);
  const left = related.filter(({ id }) => !added.includes(id));
  return (
    <OptionPicker
      label="Connected concepts"
      placeholder="Add as a branch…"
      multiple={false}
      options={left.map(({ id, title, phrase, tone }) => ({
        value: id,
        label: title,
        hint: phrase,
        tone,
      }))}
      value={[]}
      onChange={([id]) => {
        const concept = related.find((one) => one.id === id);
        if (!concept) return;
        onAdd(routes.concept(concept.id), concept.title);
        setAdded([...added, concept.id]);
        if (left.length === 1) onDone();
      }}
    />
  );
}

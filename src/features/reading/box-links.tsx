import { useEntities } from '@/data';
import { noteLink, noteOfLink, sectionsOf, type Diagram } from '@/domain';
import { linkTarget, routes } from '@/navigation';
import { CONCEPT_WORDS } from '@/shared/config/space';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { nameOfNote } from './BoxNotePanel';
import type { TextAccess } from './text-access';

/** What a box leads to, as the user calls it. Null for an address outside of the app. */
export function nameOfBoxLink(href: string, text: TextAccess, diagram: Diagram): string | null {
  const key = noteOfLink(href);
  if (key) {
    const note = diagram.notes.find((one) => one.key === key);
    return note ? nameOfNote(note) : 'This note no longer exists';
  }
  const target = linkTarget(href);
  if (!target) return null;
  if (target.id === text.ownerId && target.blockId) {
    const section = sectionsOf(text.blocks).find(({ blockId }) => blockId === target.blockId);
    return section ? section.text : 'This part no longer exists';
  }
  const { concepts, questions } = useEntities.getState();
  const found = (target.type === 'concept' ? concepts : questions).get(target.id);
  const word = target.type === 'concept' ? CONCEPT_WORDS.one : target.type;
  return found?.title ?? `This ${word} no longer exists`;
}

interface BoxLinkPickerOptions {
  text: TextAccess;
  diagram: Diagram;
  onChosen: (link: string) => void;
}

/** Finds the heading, note, concept or question that a box leads to. */
export function openBoxLinkPicker(anchor: PopupAnchor, options: BoxLinkPickerOptions): void {
  openPopover(anchor, (close) => <BoxLinkPicker {...options} onDone={close} />);
}

function BoxLinkPicker({
  text,
  diagram,
  onChosen,
  onDone,
}: BoxLinkPickerOptions & { onDone: () => void }) {
  const { concepts, questions } = useEntities();
  const { addressOf, blocks } = text;
  return (
    <OptionPicker
      label="What the box leads to"
      placeholder={`Find a heading, note or ${CONCEPT_WORDS.one}…`}
      multiple={false}
      options={[
        ...(addressOf ? sectionsOf(blocks) : []).map((section) => ({
          value: addressOf!(section.blockId),
          label: section.text,
          hint: 'Heading',
        })),
        ...diagram.notes.map((note) => ({
          value: noteLink(note.key),
          label: nameOfNote(note),
          hint: 'Note',
        })),
        ...[...concepts.values()].map(({ id, title }) => ({
          value: routes.concept(id),
          label: title,
          hint: CONCEPT_WORDS.title,
        })),
        ...[...questions.values()].map(({ id, title }) => ({
          value: routes.question(id),
          label: title,
          hint: 'Question',
        })),
      ]}
      value={[]}
      onChange={([link]) => link && onChosen(link)}
      onDone={onDone}
    />
  );
}

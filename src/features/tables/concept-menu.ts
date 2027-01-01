import { ListPlus, PanelRight, Pencil, Trash2 } from 'lucide-react';
import type { Concept, Id } from '@/domain';
import { conceptActions, conceptMenu } from '@/features/concepts';
import type { ConceptFact } from '@/features/fields';
import { openConcept } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { SHORTCUTS } from '@/shared/shortcuts';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';

/** An entry for each of these facts that can be changed. */
export const factEntries = (
  facts: readonly ConceptFact[],
  ids: readonly Id[],
  anchor: PopupAnchor,
): MenuEntry[] =>
  facts.flatMap(({ label, icon, edit }) =>
    edit ? [{ label: `${label}…`, icon, onSelect: () => edit(anchor, ids) }] : [],
  );

/** Those that are ready-made one by one, and his own ones in a list, because there can be many. */
function allFacts(
  facts: readonly ConceptFact[],
  ids: readonly Id[],
  anchor: PopupAnchor,
): MenuEntry[] {
  const own = factEntries(
    facts.filter((fact) => fact.own),
    ids,
    anchor,
  );
  return [
    ...factEntries(
      facts.filter((fact) => !fact.own),
      ids,
      anchor,
    ),
    ...(own.length > 0
      ? [{ type: 'submenu' as const, label: 'My fields', icon: ListPlus, items: own }]
      : []),
  ];
}

interface RowMenuOptions {
  anchor: PopupAnchor;
  facts: readonly ConceptFact[];
  rename: () => void;
}

/** The context menu of a row, or of several that are selected. */
export function rowMenu(
  concepts: readonly Concept[],
  { anchor, facts, rename }: RowMenuOptions,
): MenuEntry[] {
  const [first] = concepts;
  if (!first) return [];
  const ids = concepts.map(({ id }) => id);
  if (concepts.length === 1) {
    return [
      {
        label: 'Open',
        icon: PanelRight,
        shortcut: SHORTCUTS.tableOpen.keys,
        onSelect: () => openConcept(first.id),
      },
      { label: 'Rename', icon: Pencil, shortcut: SHORTCUTS.tableRename.keys, onSelect: rename },
      { type: 'separator' },
      // Its type is in the menu that it has everywhere.
      ...allFacts(
        facts.filter(({ name }) => name !== 'type'),
        ids,
        anchor,
      ),
      { type: 'separator' },
      ...conceptMenu(first),
    ];
  }
  return [
    { type: 'label', label: plural(concepts.length, 'concept') },
    ...allFacts(facts, ids, anchor),
    { type: 'separator' },
    {
      label: 'Delete',
      icon: Trash2,
      danger: true,
      onSelect: () => conceptActions.remove(ids),
    },
  ];
}

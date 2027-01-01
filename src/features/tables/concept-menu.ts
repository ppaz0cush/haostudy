import { ListPlus, PanelRight, Pencil, Trash2 } from 'lucide-react';
import type { Concept, Id } from '@/domain';
import { removeConcepts } from '@/features/concepts';
import type { ConceptFact } from '@/features/fields';
import { copyLink, openConcept, openInNewTab, routes } from '@/navigation';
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

interface ConceptMenuOptions {
  anchor: PopupAnchor;
  facts: readonly ConceptFact[];
  rename: () => void;
}

/** The context menu of one or several concepts in a table view. */
export function conceptMenu(
  concepts: readonly Concept[],
  { anchor, facts, rename }: ConceptMenuOptions,
): MenuEntry[] {
  const [first] = concepts;
  if (!first) return [];
  const ids = concepts.map(({ id }) => id);
  const path = routes.concept(first.id);
  const [readyMade, own] = [false, true].map((isOwn) =>
    factEntries(
      facts.filter((fact) => Boolean(fact.own) === isOwn),
      ids,
      anchor,
    ),
  ) as [MenuEntry[], MenuEntry[]];
  return [
    ...(concepts.length === 1
      ? ([
          {
            label: 'Open',
            icon: PanelRight,
            shortcut: SHORTCUTS.tableOpen.keys,
            onSelect: () => openConcept(first.id),
          },
          openInNewTab(path),
          {
            label: 'Rename',
            icon: Pencil,
            shortcut: SHORTCUTS.tableRename.keys,
            onSelect: rename,
          },
          copyLink(path),
          { type: 'separator' },
        ] satisfies MenuEntry[])
      : ([{ type: 'label', label: plural(concepts.length, 'concept') }] satisfies MenuEntry[])),
    ...readyMade,
    // There can be many of them.
    ...(own.length > 0
      ? [{ type: 'submenu' as const, label: 'My fields', icon: ListPlus, items: own }]
      : []),
    { type: 'separator' },
    {
      label: 'Delete',
      icon: Trash2,
      danger: true,
      onSelect: () => removeConcepts(ids),
    },
  ];
}

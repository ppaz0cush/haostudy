import { HAS_QUESTIONS, IS_NEW, IS_PRACTICED, IS_WIKI } from '@/shared/config/space';
import { formatShortcut, SHORTCUTS, type Shortcut } from '@/shared/shortcuts';
import { cn } from '@/shared/lib/cn';
import { Kbd } from '@/shared/ui/Kbd';

/** Those that do something in the Wiki, with other words where it has other things. */
const OF_WIKI: Partial<Record<keyof typeof SHORTCUTS, string>> = {
  search: SHORTCUTS.search.label,
  help: SHORTCUTS.help.label,
  newConcept: 'New wiki',
  save: SHORTCUTS.save.label,
  undo: SHORTCUTS.undo.label,
  redo: SHORTCUTS.redo.label,
  toggleSidebar: SHORTCUTS.toggleSidebar.label,
  pageBack: SHORTCUTS.pageBack.label,
  pageForward: SHORTCUTS.pageForward.label,
  onlySection: SHORTCUTS.onlySection.label,
  closePanel: 'Close note or full page',
  startWith: SHORTCUTS.startWith.label,
  editOption: 'Edit a tag in its list',
  goKnowledge: 'Wiki',
  goSettings: SHORTCUTS.goSettings.label,
  switchWorkspace: 'Draft',
  goWiki: 'Back from the Wiki',
  tableFilter: SHORTCUTS.tableFilter.label,
  tableEnter: SHORTCUTS.tableEnter.label,
  tableOpen: SHORTCUTS.tableOpen.label,
  tableRename: SHORTCUTS.tableRename.label,
  tableSelect: SHORTCUTS.tableSelect.label,
  tableViews: SHORTCUTS.tableViews.label,
  tableTopics: 'Set tags',
  tableSubpages: SHORTCUTS.tableSubpages.label,
};

/** The same for Tech and Life. Those that only these two have are marked in the registry (`isNew`). */
const OF_NEW: Partial<Record<keyof typeof SHORTCUTS, string>> = {
  search: SHORTCUTS.search.label,
  searchEverything: 'Clear the search filters',
  help: SHORTCUTS.help.label,
  newConcept: SHORTCUTS.newConcept.label,
  ...(IS_PRACTICED && { newQuestion: SHORTCUTS.newQuestion.label }),
  save: SHORTCUTS.save.label,
  undo: SHORTCUTS.undo.label,
  redo: SHORTCUTS.redo.label,
  toggleSidebar: SHORTCUTS.toggleSidebar.label,
  onlySection: SHORTCUTS.onlySection.label,
  closePanel: SHORTCUTS.closePanel.label,
  previousItem: SHORTCUTS.previousItem.label,
  nextItem: SHORTCUTS.nextItem.label,
  pageBack: SHORTCUTS.pageBack.label,
  pageForward: SHORTCUTS.pageForward.label,
  expandPanel: SHORTCUTS.expandPanel.label,
  startWith: SHORTCUTS.startWith.label,
  goSettings: SHORTCUTS.goSettings.label,
  switchWorkspace: IS_PRACTICED ? 'Life' : 'Tech',
  goWiki: 'Wiki',
  goRender: SHORTCUTS.goRender.label,
  tableFilter: SHORTCUTS.tableFilter.label,
  tableEnter: SHORTCUTS.tableEnter.label,
  tableViews: 'Switch table view',
  tableOpen: SHORTCUTS.tableOpen.label,
  tableRename: 'Edit name',
  tableSelect: SHORTCUTS.tableSelect.label,
  tableStatus: SHORTCUTS.tableStatus.label,
  tablePriority: SHORTCUTS.tablePriority.label,
  tableTopics: SHORTCUTS.tableTopics.label,
  reveal: 'Show the answer',
  back: 'Back to the one before',
  leaveAttempt: 'Leave “Missed”, to rate with 1, 2, 3',
};

const LISTED = Object.entries<Shortcut>(SHORTCUTS).flatMap(([name, shortcut]): Shortcut[] => {
  if (IS_WIKI) {
    const label = OF_WIKI[name as keyof typeof SHORTCUTS];
    return label ? [{ ...shortcut, label }] : [];
  }
  if (IS_NEW) {
    if (shortcut.group === 'Practice' && !IS_PRACTICED) return [];
    const label = OF_NEW[name as keyof typeof SHORTCUTS] ?? (shortcut.isNew && shortcut.label);
    return label ? [{ ...shortcut, label }] : [];
  }
  if (shortcut.isNew) return [];
  const isHidden = shortcut.isAboutQuestions || shortcut.group === 'Practice';
  return HAS_QUESTIONS || !isHidden ? [shortcut] : [];
});

/** Every shortcut of the workspace, grouped by where it applies. */
export function ShortcutList({ className }: { className?: string }) {
  const groups = Object.groupBy(LISTED, (shortcut) => shortcut.group);
  return (
    <div className={cn('columns-2 gap-10', className)}>
      {Object.entries(groups).map(([group, shortcuts]) => (
        <section key={group} className="mb-4 break-inside-avoid">
          <h3 className="mb-1 text-xs font-medium text-fg-faint">{group}</h3>
          <dl>
            {shortcuts?.map((shortcut) => (
              <div key={shortcut.label} className="flex h-6.5 items-center justify-between gap-4">
                <dt>{shortcut.label}</dt>
                <dd>
                  <Kbd>{formatShortcut(shortcut.keys)}</Kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

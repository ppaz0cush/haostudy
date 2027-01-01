import { ArrowLeft, ArrowRight, CornerDownRight, CopyPlus, Pencil, Trash2 } from 'lucide-react';
import { transact, undoHandle, useEntities } from '@/data';
import {
  createTableView,
  deleteTableView,
  duplicateTableView,
  moveBy,
  moveTableView,
  onOneLine,
  reorder,
  tableViewsIn,
  updateTableView,
  type Id,
  type TableView,
} from '@/domain';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { folderOptions } from './folder-actions';

const idsIn = (folderId: Id): Id[] =>
  tableViewsIn(useEntities.getState().tableViews.values(), folderId).map(({ id }) => id);

const arrange = (ids: readonly Id[]): void =>
  transact({ label: 'Move table view' }, (tx) => reorder(tx, 'tableViews', ids));

/** Changes to the table views of a folder, with their wording and undo. What is in one changes `OpenTableView.change`. */
export const viewActions = {
  create: (folderId: Id, name: string): TableView | null =>
    transact({ label: `Create table view “${name}”` }, (tx) =>
      createTableView(tx, { folderId, name }),
    ),

  rename: (id: Id, name: string): void =>
    transact({ label: 'Rename table view' }, (tx) => updateTableView(tx, id, { name })),

  duplicate: ({ id, name }: TableView): TableView | null =>
    transact({ label: `Duplicate table view “${name}”` }, (tx) =>
      duplicateTableView(tx, id, `${name} (copy)`),
    ),

  /** Right behind another one, or in front of all. */
  moveBehind({ id, folderId }: TableView, behindId: Id | null): void {
    const ids = idsIn(folderId).filter((other) => other !== id);
    arrange(ids.toSpliced(behindId ? ids.indexOf(behindId) + 1 : 0, 0, id));
  },

  moveTo: (id: Id, folderId: Id): boolean =>
    transact({ label: 'Move table view' }, (tx) => moveTableView(tx, id, folderId)),

  remove({ id, name }: TableView): void {
    transact({ label: `Delete table view “${name}”` }, (tx) => deleteTableView(tx, id));
    toast({
      title: `Deleted table view “${onOneLine(name)}”`,
      description: 'Its concepts are all still there. It is in the trash.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },
};

/** Asks for nothing but a name. The new one shows every concept, until he filters it. */
export const openNewView = (
  anchor: PopupAnchor,
  folderId: Id,
  onCreated: (view: TableView) => void,
): void =>
  openPopover(anchor, (close) => (
    <OptionEditor
      label="Name of the new table view"
      name=""
      onRename={(name) => {
        const view = viewActions.create(folderId, name);
        if (view) onCreated(view);
      }}
      onDone={close}
    />
  ));

function ViewName({ id, onDone }: { id: Id; onDone: () => void }) {
  const name = useEntities((state) => state.tableViews.get(id)?.name);
  return name === undefined ? null : (
    <OptionEditor
      label="Name of the table view"
      name={name}
      onRename={(next) => viewActions.rename(id, next)}
      onDone={onDone}
    />
  );
}

export const openViewName = (anchor: PopupAnchor, id: Id): void =>
  openPopover(anchor, (close) => <ViewName id={id} onDone={close} />);

function FolderOfView({ view, onDone }: { view: TableView; onDone: () => void }) {
  const folders = useEntities((state) => state.folders);
  return (
    <OptionPicker
      label="Folder in which it is to be"
      placeholder="Move to…"
      multiple={false}
      options={folderOptions(folders)}
      value={[view.folderId]}
      onChange={([folderId]) => folderId && viewActions.moveTo(view.id, folderId)}
      onDone={onDone}
    />
  );
}

/** The context menu of a tab. */
export function viewMenu(
  view: TableView,
  anchor: PopupAnchor,
  onCreated: (view: TableView) => void,
): MenuEntry[] {
  const ids = idsIn(view.folderId);
  const at = ids.indexOf(view.id);
  return [
    { label: 'Rename…', icon: Pencil, onSelect: () => openViewName(anchor, view.id) },
    {
      label: 'Duplicate',
      icon: CopyPlus,
      onSelect: () => {
        const copy = viewActions.duplicate(view);
        if (copy) onCreated(copy);
      },
    },
    { type: 'separator' },
    {
      label: 'Move left',
      icon: ArrowLeft,
      disabled: at <= 0,
      onSelect: () => arrange(moveBy(ids, view.id, -1)),
    },
    {
      label: 'Move right',
      icon: ArrowRight,
      disabled: at === ids.length - 1,
      onSelect: () => arrange(moveBy(ids, view.id, 1)),
    },
    {
      label: 'Move to another folder…',
      icon: CornerDownRight,
      onSelect: () => openPopover(anchor, (close) => <FolderOfView view={view} onDone={close} />),
    },
    { type: 'separator' },
    {
      label: 'Delete table view',
      icon: Trash2,
      danger: true,
      onSelect: () => viewActions.remove(view),
    },
  ];
}

import { ArrowDown, ArrowUp, CornerDownRight, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { transact, undoHandle, useEntities } from '@/data';
import {
  createFolder,
  createTableView,
  deleteFolder,
  itemsAbove,
  itemsIn,
  moveBy,
  moveFolder,
  onOneLine,
  renameFolder,
  reorder,
  withAllBelow,
  type Folder,
  type Id,
} from '@/domain';
import { goTo, routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { OptionPicker, type Option } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { setFolded } from './folder-memory';

const foldersNow = () => useEntities.getState().folders;

/** Changes to folders, with their wording and undo. */
export const folderActions = {
  /** With a first table view, so that there is something to begin with. */
  create: (name: string, parentId: Id | null): Folder | null =>
    transact({ label: `Create folder “${name}”` }, (tx) => {
      const folder = createFolder(tx, { name, parentId });
      if (folder) createTableView(tx, { folderId: folder.id, name: 'All' });
      return folder;
    }),

  rename: (id: Id, name: string): void =>
    transact({ label: 'Rename folder' }, (tx) => renameFolder(tx, id, name)),

  /** Into this folder, in front of the one at `before`, or behind all others. */
  place(id: Id, parentId: Id | null, before: Id | null): void {
    const others = itemsIn(foldersNow(), parentId).flatMap((folder) =>
      folder.id === id ? [] : [folder.id],
    );
    const at = before ? others.indexOf(before) : -1;
    const ids = at < 0 ? [...others, id] : others.toSpliced(at, 0, id);
    transact({ label: 'Move folder' }, (tx) => {
      if (moveFolder(tx, id, parentId)) reorder(tx, 'folders', ids);
    });
    if (parentId) setFolded([parentId], false);
  },

  remove({ id, name }: Folder): void {
    const inside = withAllBelow(foldersNow().values(), [id]).size - 1;
    transact({ label: `Delete folder “${name}”` }, (tx) => deleteFolder(tx, id));
    toast({
      title: `Deleted folder “${onOneLine(name)}”${inside > 0 ? ` and ${plural(inside, 'folder')} in it` : ''}`,
      description:
        'Your concepts are all still there. The folder is in the trash, with its table views.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },
};

/** Asks for nothing but a name, and opens the new folder. */
export function openNewFolder(anchor: PopupAnchor, parentId: Id | null): void {
  openPopover(anchor, (close) => (
    <OptionEditor
      label="Name of the new folder"
      name=""
      onRename={(name) => {
        const folder = folderActions.create(name, parentId);
        if (!folder) return;
        if (parentId) setFolded([parentId], false);
        goTo(routes.folder(folder.id));
      }}
      onDone={close}
    />
  ));
}

function FolderName({ id, onDone }: { id: Id; onDone: () => void }) {
  const name = useEntities((state) => state.folders.get(id)?.name);
  return name === undefined ? null : (
    <OptionEditor
      label="Name of the folder"
      name={name}
      onRename={(next) => folderActions.rename(id, next)}
      onDone={onDone}
    />
  );
}

export const openFolderName = (anchor: PopupAnchor, id: Id): void =>
  openPopover(anchor, (close) => <FolderName id={id} onDone={close} />);

/** All folders as a tree, without these and what is in them. */
export function folderOptions(
  folders: ReadonlyMap<Id, Folder>,
  without: readonly Id[] = [],
): Option[] {
  const seen = withAllBelow(folders.values(), without);
  const below = (parentId: Id | null, level: number): Option[] =>
    itemsIn(folders, parentId).flatMap(({ id, name }) => {
      if (seen.has(id)) return [];
      seen.add(id);
      const path = itemsAbove(folders, id).map((folder) => onOneLine(folder.name));
      const hint = path.toReversed().join(' / ');
      return [{ value: id, label: name, hint, level }, ...below(id, level + 1)];
    });
  return below(null, 0);
}

const TOP = 'top';

function FolderAbove({ id, onDone }: { id: Id; onDone: () => void }) {
  const folders = useEntities((state) => state.folders);
  return (
    <OptionPicker
      label="Folder in which it is to be"
      placeholder="Move into…"
      multiple={false}
      options={[
        { value: TOP, label: 'No folder: to the first level', level: 0 },
        ...folderOptions(folders, [id]),
      ]}
      value={[folders.get(id)?.parentId ?? TOP]}
      onChange={([parentId]) =>
        folderActions.place(id, !parentId || parentId === TOP ? null : parentId, null)
      }
      onDone={onDone}
    />
  );
}

/** The context menu of a folder, in the sidebar and on its page. */
export function folderMenu(folder: Folder, anchor: PopupAnchor): MenuEntry[] {
  const { id } = folder;
  const folders = foldersNow();
  const parentId = folders.has(folder.parentId ?? '') ? folder.parentId : null;
  const ids = itemsIn(folders, parentId).map((other) => other.id);
  const at = ids.indexOf(id);
  const move = (by: number) =>
    transact({ label: 'Move folder' }, (tx) => reorder(tx, 'folders', moveBy(ids, id, by)));
  return [
    {
      label: 'New folder in it…',
      icon: FolderPlus,
      onSelect: () => openNewFolder(anchor, id),
    },
    { label: 'Rename…', icon: Pencil, onSelect: () => openFolderName(anchor, id) },
    { type: 'separator' },
    { label: 'Move up', icon: ArrowUp, disabled: at <= 0, onSelect: () => move(-1) },
    {
      label: 'Move down',
      icon: ArrowDown,
      disabled: at === ids.length - 1,
      onSelect: () => move(1),
    },
    {
      label: 'Move into…',
      icon: CornerDownRight,
      onSelect: () => openPopover(anchor, (close) => <FolderAbove id={id} onDone={close} />),
    },
    { type: 'separator' },
    {
      label: 'Delete folder',
      icon: Trash2,
      danger: true,
      onSelect: () => folderActions.remove(folder),
    },
  ];
}

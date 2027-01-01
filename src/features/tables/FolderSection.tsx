import { ChevronDown, ChevronRight, Folder as FolderIcon, Plus } from 'lucide-react';
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { Link, useMatch } from 'react-router';
import { useEntities } from '@/data';
import { itemsAbove, itemsIn, onOneLine, type Folder, type Id } from '@/domain';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { folderMenu, openNewFolder } from './folder-actions';
import { setFolded, useFolderMemory } from './folder-memory';
import { useFolderDrag } from './use-folder-drag';

/** At the pointer, or below the link when the menu was opened with the keyboard. */
const placeOf = ({ clientX: x, clientY: y, currentTarget }: MouseEvent) =>
  x > 0 || y > 0 ? { x, y } : currentTarget;

/** The part of the sidebar that belongs to the user: his folders, as deep as he likes. */
export function FolderSection() {
  const folders = useEntities((state) => state.folders);
  const folded = useFolderMemory((state) => state.folded);
  const currentId = useMatch('/folders/:id')?.params.id;
  const drag = useFolderDrag();

  // Whoever comes from somewhere else, for example from Ctrl+K, sees where he is. He can fold it again after that.
  useEffect(() => {
    if (!currentId) return;
    const above = itemsAbove(useEntities.getState().folders, currentId);
    setFolded(
      above.map(({ id }) => id),
      false,
    );
  }, [currentId]);

  const seen = new Set<Id>();
  const rowsIn = (parentId: Id | null, level: number): ReactNode[] =>
    itemsIn(folders, parentId).flatMap((folder) => {
      // Two computers can have put two folders into each other.
      if (seen.has(folder.id)) return [];
      seen.add(folder.id);
      const hasMore = itemsIn(folders, folder.id).length > 0;
      const isOpen = hasMore && !folded.includes(folder.id);
      return [
        <FolderRow
          key={folder.id}
          folder={folder}
          level={level}
          hasMore={hasMore}
          isOpen={isOpen}
          isCurrent={folder.id === currentId}
          drag={drag}
        />,
        ...(isOpen ? rowsIn(folder.id, level + 1) : []),
      ];
    });
  const rows = rowsIn(null, 0);

  return (
    <section aria-label="Folders" className="flex flex-col gap-px">
      <div className="flex h-7 shrink-0 items-center justify-between pr-0.5 pl-2 text-xs font-medium text-fg-faint">
        Folders
        <IconButton
          icon={Plus}
          size="sm"
          label="New folder"
          onClick={({ currentTarget }) => openNewFolder(currentTarget, null)}
        />
      </div>
      {rows}
    </section>
  );
}

interface FolderRowProps {
  folder: Folder;
  level: number;
  /** Whether there are folders in it. */
  hasMore: boolean;
  isOpen: boolean;
  isCurrent: boolean;
  drag: ReturnType<typeof useFolderDrag>;
}

function FolderRow({ folder, level, hasMore, isOpen, isCurrent, drag }: FolderRowProps) {
  const { id } = folder;
  const name = onOneLine(folder.name);
  const row = useRef<HTMLDivElement>(null);
  // Only when it becomes the current one, so that nobody is taken back while looking for another.
  useEffect(() => {
    if (isCurrent) row.current?.scrollIntoView({ block: 'nearest' });
  }, [isCurrent]);
  const place = drag.target?.id === id ? drag.target.place : null;
  const Chevron = isOpen ? ChevronDown : ChevronRight;
  return (
    <div
      ref={row}
      {...drag.handleFor(folder)}
      onContextMenu={(event) => {
        event.preventDefault();
        const anchor = placeOf(event);
        openMenu(anchor, folderMenu(folder, anchor));
      }}
      style={{ paddingLeft: level * 14 }}
      className={cn(
        'group relative flex h-7 shrink-0 items-center rounded-md pr-0.5 text-fg-muted hover:bg-hover hover:text-fg',
        isCurrent && 'bg-active font-medium text-fg',
        drag.draggedId === id && 'opacity-50',
        place === 'in' && 'bg-accent-soft ring-1 ring-accent ring-inset',
        place === 'before' &&
          'before:absolute before:inset-x-1 before:-top-px before:h-0.5 before:rounded-full before:bg-accent',
        place === 'after' &&
          'after:absolute after:inset-x-1 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent',
      )}
    >
      {hasMore ? (
        <button
          type="button"
          aria-label={`Folders in ${name}`}
          aria-expanded={isOpen}
          onClick={() => setFolded([id], isOpen)}
          className="flex size-5.5 shrink-0 items-center justify-center rounded-md text-fg-faint hover:bg-hover hover:text-fg"
        >
          <Chevron size={13} aria-hidden />
        </button>
      ) : (
        <span className="w-5.5 shrink-0" />
      )}
      <Link
        to={routes.folder(id)}
        title={name}
        aria-current={isCurrent ? 'page' : undefined}
        // Dragging moves the row, and not the address of the link.
        draggable={false}
        className="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md"
      >
        <FolderIcon size={14} aria-hidden className="shrink-0" />
        <span className="truncate">{name}</span>
      </Link>
      <IconButton
        icon={Plus}
        size="sm"
        label={`New folder in ${name}`}
        // The keyboard has the menu, and does not have to pass twice as many places.
        tabIndex={-1}
        onClick={({ currentTarget }) => openNewFolder(currentTarget, id)}
        className="opacity-0 group-hover:opacity-100 aria-expanded:opacity-100"
      />
    </div>
  );
}

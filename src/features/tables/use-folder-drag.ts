import { useState, type DragEvent } from 'react';
import { useEntities } from '@/data';
import { canBeIn, itemsIn, type Folder, type Id } from '@/domain';
import { folderActions } from './folder-actions';

type Place = 'before' | 'in' | 'after';
interface Target {
  id: Id;
  place: Place;
}

/** Above the middle of a row is before it, below it is behind it, and the middle itself is in it. */
function placeAt({ clientY, currentTarget }: DragEvent): Place {
  const { top, height } = currentTarget.getBoundingClientRect();
  const at = (clientY - top) / height;
  return at < 0.28 ? 'before' : at > 0.72 ? 'after' : 'in';
}

/** Moves a folder by dragging it, to another place or into another folder. Only a mark shows where it would go. */
export function useFolderDrag() {
  const [draggedId, setDraggedId] = useState<Id | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const end = () => {
    setDraggedId(null);
    setTarget(null);
  };
  const folders = useEntities((state) => state.folders);
  const parentOf = ({ id, parentId }: Folder, place: Place) =>
    place === 'in' ? id : folders.has(parentId ?? '') ? parentId : null;

  return {
    draggedId,
    target,
    handleFor: (folder: Folder) => ({
      draggable: true,
      onDragStart: (event: DragEvent) => {
        event.dataTransfer.effectAllowed = 'move';
        setDraggedId(folder.id);
      },
      onDragEnd: end,
      onDragOver: (event: DragEvent) => {
        if (!draggedId) return;
        const place = placeAt(event);
        if (draggedId === folder.id || !canBeIn(folders, draggedId, parentOf(folder, place))) {
          setTarget(null);
          return;
        }
        event.preventDefault();
        if (target?.id !== folder.id || target.place !== place) setTarget({ id: folder.id, place });
      },
      onDrop: (event: DragEvent) => {
        if (!draggedId || !target) return;
        event.preventDefault();
        const parentId = parentOf(folder, target.place);
        const siblings = itemsIn(folders, parentId).filter(({ id }) => id !== draggedId);
        const at = siblings.findIndex(({ id }) => id === folder.id);
        const before = { before: folder.id, in: null, after: siblings[at + 1]?.id ?? null };
        folderActions.place(draggedId, parentId, before[target.place]);
        end();
      },
    }),
  };
}

import { Ellipsis, Trash2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  addBoxNotes,
  diagramsIn,
  isEmptyDocument,
  isSame,
  mergeBlocks,
  removeBlock,
  renameBoxNote,
  writeBoxNote,
  type BoxNote,
  type DocBlock,
  type Id,
} from '@/domain';
import { EditablePart } from '@/features/documents';
import { copyLink } from '@/navigation';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { ResizeHandle } from '@/shared/ui/ResizeHandle';
import { toastRemoved } from './diagram-actions';
import { NOTE_WIDTH, useReader } from './reading-view';
import type { TextAccess } from './text-access';

interface BoxNotePanelProps {
  text: TextAccess;
  diagramId: Id;
  note: BoxNote;
  isEditing: boolean;
  onClose: () => void;
}

/** What a box is about: a text beside the diagram, which is stored within the text that shows the diagram. */
export function BoxNotePanel({ text, diagramId, note, isEditing, onClose }: BoxNotePanelProps) {
  const { blockId, key, title } = note;
  const isDeletedHere = useRef(false);
  const stored = useReader((state) => state.noteWidth);
  const [width, setWidth] = useState(stored);
  useShortcut(SHORTCUTS.closePanel.keys, onClose);
  const write = (blocks: DocBlock[], basedOn: readonly DocBlock[]) =>
    text.change?.(null, (all) => {
      const now = diagramsIn(all)
        .flatMap(({ notes }) => notes)
        .find((other) => other.blockId === blockId);
      if (!now) {
        // Somebody else has deleted it while he was writing. His words come back, if possible to where they were.
        if (isDeletedHere.current || isEmptyDocument(blocks)) return all;
        const restored = addBoxNotes(all, diagramId, [{ key, title, blocks }]);
        return restored === all ? [...all, ...blocks] : restored;
      }
      return writeBoxNote(
        all,
        blockId,
        isSame(now.blocks, basedOn) ? blocks : mergeBlocks(basedOn, blocks, now.blocks),
      );
    });
  return (
    <aside
      aria-label="Note"
      style={{ width }}
      className="relative flex max-w-[70%] shrink-0 flex-col border-l border-line bg-bg"
    >
      <ResizeHandle
        label="Width of the note"
        width={width}
        {...NOTE_WIDTH}
        edge="left"
        onResize={setWidth}
        onResized={(noteWidth) => useReader.setState({ noteWidth })}
      />
      <div className="flex h-9 shrink-0 items-center gap-1 px-3">
        <span className="flex-1 text-xs text-fg-faint">Note</span>
        <IconButton
          size="sm"
          icon={Ellipsis}
          label="Note actions"
          onClick={(event) =>
            openMenu(event.currentTarget, [
              ...(text.addressOf ? [copyLink(text.addressOf(blockId))] : []),
              ...(isEditing
                ? [
                    { type: 'separator' as const },
                    {
                      label: 'Delete note',
                      icon: Trash2,
                      danger: true,
                      onSelect: () => {
                        isDeletedHere.current = true;
                        onClose();
                        text.change?.('Delete note', (blocks) => removeBlock(blocks, blockId));
                        toastRemoved('Deleted the note');
                      },
                    },
                  ]
                : []),
            ])
          }
        />
        <IconButton size="sm" icon={X} label="Close note" onClick={onClose} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-16">
        <h2 className="mb-2 text-xl leading-7 font-semibold">
          {isEditing ? (
            <InlineEdit
              label="Title of the note"
              value={title}
              placeholder="Untitled note"
              wrap
              onCommit={(next) =>
                text.change?.('Rename note', (blocks) => renameBoxNote(blocks, blockId, next))
              }
            />
          ) : (
            nameOfNote(note)
          )}
        </h2>
        <EditablePart
          ownerId={text.ownerId}
          blocks={note.blocks}
          onChange={write}
          isReadOnly={!isEditing}
          placeholder="What is this box about?"
        />
      </div>
    </aside>
  );
}

export const nameOfNote = ({ title }: Pick<BoxNote, 'title'>): string => title || 'Untitled note';

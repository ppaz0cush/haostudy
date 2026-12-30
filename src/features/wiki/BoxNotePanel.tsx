import { Ellipsis, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { changeWiki, undoWikiHandle, useWiki } from '@/data';
import { deleteBoxNote, nowIso, patch, type Id } from '@/domain';
import { copyLink, routes } from '@/navigation';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { ResizeHandle } from '@/shared/ui/ResizeHandle';
import { toast } from '@/shared/ui/toast';
import { NOTE_WIDTH, useIsEditing, useReader } from './wiki-view';
import { WikiText } from './wiki-text';

/** What a box is about: a plain document beside the diagram. */
export function BoxNotePanel({ id, onClose }: { id: Id; onClose: () => void }) {
  const note = useWiki((state) => state.boxNotes.get(id));
  const stored = useReader((state) => state.noteWidth);
  const [width, setWidth] = useState(stored);
  const isEditing = useIsEditing();
  useShortcut(SHORTCUTS.closePanel.keys, onClose);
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
        {note && (
          <IconButton
            size="sm"
            icon={Ellipsis}
            label="Note actions"
            onClick={(event) =>
              openMenu(event.currentTarget, [
                copyLink(routes.note(id)),
                { type: 'separator' },
                {
                  label: 'Delete note',
                  icon: Trash2,
                  danger: true,
                  onSelect: () => {
                    onClose();
                    changeWiki('Delete note', (tx) => deleteBoxNote(tx, id));
                    toast({
                      title: 'Deleted the note',
                      action: { label: 'Undo', onClick: undoWikiHandle() },
                    });
                  },
                },
              ])
            }
          />
        )}
        <IconButton size="sm" icon={X} label="Close note" onClick={onClose} />
      </div>
      {note ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-16">
          <h2 className="mb-2 text-xl leading-7 font-semibold">
            {isEditing ? (
              <InlineEdit
                label="Title of the note"
                value={note.title}
                placeholder="Untitled note"
                wrap
                onCommit={(title) =>
                  changeWiki('Rename note', (tx) =>
                    patch(tx, 'boxNotes', id, { title, updatedAt: nowIso() }),
                  )
                }
              />
            ) : (
              note.title.trim() || 'Untitled note'
            )}
          </h2>
          <WikiText table="boxNotes" id={id} placeholder="What is this box about?" />
        </div>
      ) : (
        <EmptyState title="This note no longer exists" className="flex-1" />
      )}
    </aside>
  );
}

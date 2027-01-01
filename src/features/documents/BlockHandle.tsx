import {
  DragHandleMenu,
  SideMenu,
  SideMenuController,
  useBlockNoteEditor,
  useComponentsContext,
  useExtensionState,
  type SideMenuProps,
  BlockColorsItem,
  RemoveBlockItem,
  TableColumnHeaderItem,
  TableRowHeaderItem,
  useDictionary,
} from '@blocknote/react';
import { SideMenuExtension } from '@blocknote/core/extensions';
import { createContext, use } from 'react';
import type { EditorNotes } from './editor-notes';
import type { DocBlock } from '@/domain';
import type { MenuItem, PopupAnchor } from '@/shared/ui/menu-types';
import { fromEditor } from './editor-schema';

/** What else can be done with a block, or with all that are selected. */
export type BlockActions = (blocks: readonly DocBlock[], anchor: PopupAnchor) => MenuItem[];

export const BlockActionsContext = createContext<BlockActions | null>(null);

/** BlockNote's handle beside a block, with more in its menu. */
export function BlockHandle({ notes }: { notes: EditorNotes | null }) {
  return (
    <NotesContext value={notes}>
      <SideMenuController sideMenu={Handle} />
    </NotesContext>
  );
}

/** Null where there are no notes. */
const NotesContext = createContext<EditorNotes | null>(null);

const Handle = (props: SideMenuProps) => <SideMenu {...props} dragHandleMenu={HandleMenu} />;

function HandleMenu() {
  const { Generic } = useComponentsContext()!;
  const names = useDictionary().drag_handle;
  const editor = useBlockNoteEditor();
  const blockId = useExtensionState(SideMenuExtension, {
    editor,
    selector: (state) => state?.blockId,
  });
  const actions = use(BlockActionsContext);
  const notes = use(NotesContext);
  const hasNote = Boolean(blockId && (editor.getBlock(blockId)?.props as { note?: string })?.note);
  const choose = (): readonly DocBlock[] => {
    const selected = editor.getSelection()?.blocks;
    if (selected?.some(({ id }) => id === blockId)) return fromEditor(selected);
    const block = blockId && editor.getBlock(blockId);
    return block ? fromEditor([block]) : [];
  };
  const at = blockId
    ? document.querySelector(`[data-id="${CSS.escape(blockId)}"]`)?.getBoundingClientRect()
    : undefined;
  const anchor = { x: at?.left ?? 0, y: at?.top ?? 0 };
  return (
    <DragHandleMenu>
      {notes && blockId && (
        <Generic.Menu.Item
          className="bn-menu-item whitespace-nowrap"
          // Once the menu is gone, because it gives the focus back to the text.
          onClick={() => setTimeout(() => notes.openBlock(blockId))}
        >
          {hasNote ? 'Open note' : 'Add note'}
        </Generic.Menu.Item>
      )}
      {actions?.(choose(), anchor).map(({ label, onSelect }) => (
        <Generic.Menu.Item
          key={label}
          className="bn-menu-item whitespace-nowrap"
          onClick={onSelect}
        >
          {label}
        </Generic.Menu.Item>
      ))}
      <BlockColorsItem>{names.colors_menuitem}</BlockColorsItem>
      <TableRowHeaderItem>{names.header_row_menuitem}</TableRowHeaderItem>
      <TableColumnHeaderItem>{names.header_column_menuitem}</TableColumnHeaderItem>
      <RemoveBlockItem>{names.delete_menuitem}</RemoveBlockItem>
    </DragHandleMenu>
  );
}

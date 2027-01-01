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
import { NotesContext } from './editor-notes';
import type { DocBlock } from '@/domain';
import type { MenuItem } from '@/shared/ui/menu-types';
import { chosenBlocks, dragFromOneColumn } from './chosen-blocks';
import { fromEditor, type DocumentEditor } from './editor-schema';

/** What else can be done with a block, or with all that are selected. */
export type BlockActions = (blocks: readonly DocBlock[]) => MenuItem[];

export const BlockActionsContext = createContext<BlockActions | null>(null);

/** BlockNote's handle beside a block, with more in its menu. */
export const BlockHandle = () => <SideMenuController sideMenu={Handle} />;

function Handle(props: SideMenuProps) {
  const editor = useBlockNoteEditor() as unknown as DocumentEditor;
  const blockId = useExtensionState(SideMenuExtension, {
    selector: (state) => state?.blockId,
  });
  return (
    <div
      className="contents"
      onDragStartCapture={() => blockId && dragFromOneColumn(editor, blockId)}
    >
      <SideMenu {...props} dragHandleMenu={HandleMenu} />
    </div>
  );
}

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
    const selected = chosenBlocks(editor as unknown as DocumentEditor);
    if (selected?.some(({ id }) => id === blockId)) return fromEditor(selected);
    const block = blockId && editor.getBlock(blockId);
    return block ? fromEditor([block]) : [];
  };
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
      {actions?.(choose()).map(({ label, onSelect }) => (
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

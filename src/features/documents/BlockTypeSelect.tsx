import {
  useBlockNoteEditor,
  useComponentsContext,
  useEditorState,
  usePortalElement,
} from '@blocknote/react';
import { TEXT_TYPES, type BlockType } from './block-types';
import { chosenBlocks } from './chosen-blocks';
import type { DocumentEditor, EditorBlock } from './editor-schema';
import { turnInto } from './turn-into';

/** What the selected lines are, and what they can become. */
export function BlockTypeSelect() {
  const editor = useBlockNoteEditor() as unknown as DocumentEditor;
  const Select = useComponentsContext()!.FormattingToolbar.Select;
  const portalElement = usePortalElement();
  const blocks = useEditorState({
    editor,
    selector: () => {
      const chosen = chosenBlocks(editor, { opensLists: true });
      return chosen ?? [editor.getTextCursorPosition().block];
    },
  });
  const current = TEXT_TYPES.find((type) => isOfType(blocks[0]!, type));
  if (!current) return null;
  return (
    <Select
      className="bn-toolbar-select"
      portalElement={portalElement}
      items={TEXT_TYPES.map((type) => ({
        text: type.label,
        icon: <type.icon size={14} />,
        isSelected: type === current,
        onClick: () => {
          editor.focus();
          turnInto(editor, blocks, type);
        },
      }))}
    />
  );
}

const isOfType = (block: EditorBlock, { type, props = {} }: BlockType): boolean =>
  block.type === type &&
  Object.entries(props).every(
    ([name, value]) => (block.props as Record<string, unknown>)[name] === value,
  );

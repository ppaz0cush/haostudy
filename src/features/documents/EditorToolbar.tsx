import {
  FileDownloadButton,
  FormattingToolbar,
  FormattingToolbarController,
  getFormattingToolbarItems,
  useBlockNoteEditor,
  useSelectedBlocks,
} from '@blocknote/react';
import { BlockTypeSelect } from './BlockTypeSelect';
import { fromEditor } from './editor-schema';
import { isStoredFile, saveStoredFile } from './stored-files';

/** BlockNote's toolbar for the selection, with names for blocks as in the "/" menu and another way to download. */
export function EditorToolbar() {
  return <FormattingToolbarController formattingToolbar={Toolbar} />;
}

function Toolbar() {
  const blocks = useSelectedBlocks();
  // Nothing in it applies to a drawing, and without a button it is a small empty ring above the picture.
  if (blocks.every((block) => block.type === 'drawing')) return null;
  return (
    <FormattingToolbar>
      {getFormattingToolbarItems().map((item) => {
        if (item.key === 'blockTypeSelect') return <BlockTypeSelect key={item.key} />;
        return item.key === 'fileDownloadButton' ? <DownloadButton key={item.key} /> : item;
      })}
    </FormattingToolbar>
  );
}

/** BlockNote's button opens every file in a new tab. That is only right for a linked one. */
function DownloadButton() {
  const editor = useBlockNoteEditor();
  return (
    <span
      role="presentation"
      className="contents"
      onClickCapture={(event) => {
        const selected = editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block];
        const [file] = fromEditor(selected);
        if (!file || !isStoredFile(file)) return;
        event.stopPropagation();
        void saveStoredFile(file);
      }}
    >
      <FileDownloadButton />
    </span>
  );
}

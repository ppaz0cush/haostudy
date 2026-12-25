import {
  FileDownloadButton,
  FormattingToolbar,
  FormattingToolbarController,
  getFormattingToolbarItems,
  useBlockNoteEditor,
} from '@blocknote/react';
import { fromEditor } from './editor-schema';
import { isStoredFile, saveStoredFile } from './stored-files';

/** BlockNote's toolbar for the selection, with another way to download. */
export function EditorToolbar() {
  return <FormattingToolbarController formattingToolbar={Toolbar} />;
}

const Toolbar = () => (
  <FormattingToolbar>
    {getFormattingToolbarItems().map((item) =>
      item.key === 'fileDownloadButton' ? <DownloadButton key={item.key} /> : item,
    )}
  </FormattingToolbar>
);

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

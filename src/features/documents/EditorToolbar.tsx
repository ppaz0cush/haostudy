import {
  DeleteLinkButton,
  EditLinkButton,
  FileDownloadButton,
  FormattingToolbar,
  FormattingToolbarController,
  getFormattingToolbarItems,
  LinkToolbar,
  LinkToolbarController,
  OpenLinkButton,
  useBlockNoteEditor,
  useSelectedBlocks,
  type LinkToolbarProps,
} from '@blocknote/react';
import { hrefOf } from '@/navigation';
import { BlockTypeSelect } from './BlockTypeSelect';
import { fromEditor } from './editor-schema';
import { isStoredFile, saveStoredFile } from './stored-files';

/** BlockNote's toolbar for the selection, with names for blocks as in the "/" menu and another way to download. */
export function EditorToolbar() {
  return <FormattingToolbarController formattingToolbar={Toolbar} />;
}

function Toolbar() {
  const blocks = useSelectedBlocks();
  // Nothing in it applies to a drawing or diagram, and without a button it is a small empty ring above the picture.
  if (blocks.every((block) => ['drawing', 'diagram'].includes(block.type))) return null;
  return (
    <FormattingToolbar>
      {getFormattingToolbarItems().map((item) => {
        if (item.key === 'blockTypeSelect') return <BlockTypeSelect key={item.key} />;
        return item.key === 'fileDownloadButton' ? <DownloadButton key={item.key} /> : item;
      })}
    </FormattingToolbar>
  );
}

/** BlockNote's toolbar for a link. It would open what is written in the text, which does not say so when that is in Draft. */
export function LinkBar() {
  return <LinkToolbarController linkToolbar={LinkButtons} />;
}

function LinkButtons(props: LinkToolbarProps) {
  return (
    <LinkToolbar {...props}>
      <EditLinkButton {...props} />
      <OpenLinkButton url={hrefOf(props.url)} />
      <DeleteLinkButton {...props} />
    </LinkToolbar>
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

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
  useComponentsContext,
  useEditorState,
  useSelectedBlocks,
  type LinkToolbarProps,
} from '@blocknote/react';
import { MessageSquareText } from 'lucide-react';
import { use } from 'react';
import { tabHrefOf } from '@/navigation';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { BlockTypeSelect } from './BlockTypeSelect';
import { noteLabel, NotesContext } from './editor-notes';
import { fromEditor, type DocumentEditor } from './editor-schema';
import { isStoredFile, saveStoredFile } from './stored-files';

/** BlockNote's toolbar for the selection, with names for blocks as in the "/" menu and another way to download. */
export const EditorToolbar = () => (
  <FormattingToolbarController formattingToolbar={Toolbar} floatingUIOptions={PLACE} />
);

/** `editor-theme.css` keeps it in the window. The other number is BlockNote's own. */
const PLACE = { elementProps: { className: 'doc-toolbar-place', style: { zIndex: 40 } } };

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
      <NoteButton key="note" />
    </FormattingToolbar>
  );
}

/** “Add note” for the selected words, or the note that one of them has already. */
function NoteButton() {
  const notes = use(NotesContext);
  const editor = useBlockNoteEditor() as unknown as DocumentEditor;
  const Button = useComponentsContext()!.FormattingToolbar.Button;
  const label = useEditorState({ editor, selector: () => noteLabel(editor) });
  if (!notes || !label) return null;
  return (
    <Button
      className="bn-toolbar-button"
      label={label}
      mainTooltip={label}
      secondaryTooltip={formatShortcut(SHORTCUTS.addNote.keys)}
      icon={<MessageSquareText size={16} />}
      isSelected={label === 'Open note'}
      onClick={() => notes.openSelected()}
    />
  );
}

/** BlockNote's toolbar for a link. It would open what is written in the text, which does not say in which workspace that is. */
export function LinkBar() {
  return (
    <LinkToolbarController
      linkToolbar={LinkButtons}
      // Hovering shows notes and nothing else. The bar is there when the cursor is in the link.
      floatingUIOptions={{ useHoverProps: { enabled: false } }}
    />
  );
}

function LinkButtons(props: LinkToolbarProps) {
  return (
    <LinkToolbar {...props}>
      <EditLinkButton {...props} />
      <OpenLinkButton url={tabHrefOf(props.url)} />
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

import '@blocknote/shadcn/style.css';
import type { PartialBlock } from '@blocknote/core';
import { SyntaxHighlightingExtension } from '@blocknote/core/extensions';
import { useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/shadcn';
import { useEffect, useEffectEvent, useRef } from 'react';
import { addAttachment, resolveAttachmentUrl } from '@/data';
import { mergeBlocks, type DocBlock } from '@/domain';
import { UI } from '@/shared/config/ui-config';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { useResolvedTheme } from '@/shared/preferences';
import { BlockMenu } from './BlockMenu';
import { useFollowLink } from './document-links';
import { openSelectedDrawing, pasteDrawings } from './drawing-commands';
import { schema } from './editor-schema';
import { getHighlighter } from './highlight';

const syntaxHighlighter = SyntaxHighlightingExtension({ createHighlighter: getHighlighter });

type EditorBlock = PartialBlock<typeof schema.blockSchema>;

/** Our stored blocks have the same structure as BlockNote's; this is where the types meet. */
const toEditor = (blocks: readonly DocBlock[]) => blocks as unknown as EditorBlock[];
const fromEditor = (blocks: unknown) => blocks as DocBlock[];

interface BlockEditorProps {
  initialBlocks: readonly DocBlock[];
  /** Raised when the stored content was changed from outside and must replace what is shown. */
  externalRevision: number;
  onChange: (blocks: DocBlock[]) => void;
  autoFocus?: boolean;
  placeholder: string;
}

/** The rich-text editor. Loaded on demand through EditableDocument. */
export default function BlockEditor({
  initialBlocks,
  externalRevision,
  onChange,
  autoFocus,
  placeholder,
}: BlockEditorProps) {
  const theme = useResolvedTheme();
  const follow = useFollowLink();
  const followRef = useRef(follow);
  useEffect(() => {
    followRef.current = follow;
  });

  const editor = useCreateBlockNote({
    schema,
    extensions: [syntaxHighlighter],
    initialContent: initialBlocks.length > 0 ? toEditor(initialBlocks) : undefined,
    uploadFile: async (file) => addAttachment(file),
    resolveFileUrl: resolveAttachmentUrl,
    placeholders: { default: placeholder, emptyDocument: placeholder },
    links: {
      isValidLink: (href) => /^(https?:|mailto:|\/)/.test(href),
      onClick: (event) => {
        const href = (event.target as Element).closest('a')?.getAttribute('href');
        if (href) followRef.current(href, event);
      },
    },
    pasteHandler: ({ event, editor: target, defaultPasteHandler }) =>
      pasteDrawings(event, target) || defaultPasteHandler(),
    tables: { headers: true, cellBackgroundColor: true, cellTextColor: true, splitCells: true },
  });

  useEffect(() => {
    if (autoFocus) editor.focus();
  }, [editor, autoFocus]);

  /** The content that this editor and the stored document last had in common. */
  const synced = useRef(initialBlocks);
  const save = useDebouncedCallback(() => {
    synced.current = fromEditor(editor.document);
    onChange(fromEditor(editor.document));
  }, UI.documentSaveDelay);

  const showExternalChange = useEffectEvent(() => {
    const hasDraft = save.cancel();
    // What was typed since the last save must survive, too.
    const next = hasDraft
      ? mergeBlocks(synced.current, fromEditor(editor.document), initialBlocks)
      : initialBlocks;
    const cursor = editor.isFocused() ? editor.getTextCursorPosition().block.id : null;
    editor.replaceBlocks(editor.document, toEditor(next));
    if (cursor && editor.getBlock(cursor)) editor.setTextCursorPosition(cursor, 'end');
    // Replacing counts as a change for the editor, but there is only something to save for a draft.
    save.cancel();
    synced.current = initialBlocks;
    if (hasDraft) save.call();
  });
  const shownRevision = useRef(externalRevision);
  useEffect(() => {
    if (shownRevision.current === externalRevision) return;
    shownRevision.current = externalRevision;
    showExternalChange();
  }, [externalRevision]);

  return (
    <BlockNoteView
      editor={editor}
      theme={theme}
      onChange={() => save.call()}
      onBlur={() => save.flush()}
      onKeyDownCapture={(event) => {
        if (event.key !== 'Enter' || event.target !== editor.domElement) return;
        if (!openSelectedDrawing(editor)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      slashMenu={false}
      className="doc-editor"
      data-testid="document-editor"
    >
      <BlockMenu editor={editor} />
    </BlockNoteView>
  );
}

import '@blocknote/shadcn/style.css';
import { BlockNoteSchema, createCodeBlockSpec, type PartialBlock } from '@blocknote/core';
import { SyntaxHighlightingExtension } from '@blocknote/core/extensions';
import { useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/shadcn';
import { useEffect, useRef } from 'react';
import { addAttachment, resolveAttachmentUrl } from '@/data';
import type { DocBlock } from '@/domain';
import { UI } from '@/shared/config/ui-config';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { useResolvedTheme } from '@/shared/preferences';
import { useFollowLink } from './document-links';
import { CODE_LANGUAGES, getHighlighter } from './highlight';

const schema = BlockNoteSchema.create().extend({
  blockSpecs: {
    codeBlock: createCodeBlockSpec({
      defaultLanguage: 'text',
      supportedLanguages: Object.fromEntries(
        Object.entries<{ name: string; aliases?: readonly string[] }>(CODE_LANGUAGES).map(
          ([key, { name, aliases = [] }]) => [key, { name, aliases: [...aliases] }],
        ),
      ),
    }),
  },
});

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
    tables: { headers: true, cellBackgroundColor: true, cellTextColor: true, splitCells: true },
  });

  const shownRevision = useRef(externalRevision);
  useEffect(() => {
    if (shownRevision.current === externalRevision) return;
    shownRevision.current = externalRevision;
    editor.replaceBlocks(editor.document, toEditor(initialBlocks));
  }, [editor, externalRevision, initialBlocks]);

  useEffect(() => {
    if (autoFocus) editor.focus();
  }, [editor, autoFocus]);

  const save = useDebouncedCallback(
    () => onChange(fromEditor(editor.document)),
    UI.documentSaveDelay,
  );

  return (
    <BlockNoteView
      editor={editor}
      theme={theme}
      onChange={() => save.call()}
      onBlur={() => save.flush()}
      className="doc-editor"
      data-testid="document-editor"
    />
  );
}

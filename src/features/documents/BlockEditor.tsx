import '@blocknote/shadcn/style.css';
import { SyntaxHighlightingExtension } from '@blocknote/core/extensions';
import { TableHandlesController, useCreateBlockNote } from '@blocknote/react';
import { BlockNoteView } from '@blocknote/shadcn';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { addAttachment, resolveAttachmentUrl } from '@/data';
import { isEmptyDocument, isSame, mergeBlocks, type DocBlock, type Id, type Tx } from '@/domain';
import { StepInTextContext } from '@/features/drawings';
import { UI } from '@/shared/config/ui-config';
import { useDebouncedCallback } from '@/shared/hooks/use-debounced-callback';
import { cn } from '@/shared/lib/cn';
import { finishBeforeLeaving } from '@/shared/lib/unfinished';
import { useResolvedTheme } from '@/shared/preferences';
import { keyOf, SHORTCUTS } from '@/shared/shortcuts';
import { BlockActionsContext, BlockHandle, type BlockActions } from './BlockHandle';
import { BlockMenu } from './BlockMenu';
import { columnDropCursor } from './column-blocks';
import { useFollowLink } from '@/navigation';
import { openSelectedDrawing, pasteDrawings } from './drawing-commands';
import {
  continueBelow,
  continueLastLine,
  openAroundCursor,
  renewCursor,
  selectedBlock,
  typeInto,
} from './cursor';
import { createAppSteps } from './app-steps';
import { keepWordsAhead } from './delete-ahead';
import { createNotes, NotesContext, showNotes } from './editor-notes';
import { fromEditor, schema, toEditor, type DocumentEditor } from './editor-schema';
import { EditorToolbar, LinkBar } from './EditorToolbar';
import { getHighlighter } from './highlight';
import { MentionMenu, prepareEnter } from './MentionMenu';
import { findWaitingLine, showOutsideChange } from './outside-changes';
import { keepOutsideText } from './outside-text';
import { pasteContent } from './pasted-content';
import { insertImageFile, storeInsertedImages } from './pasted-images';
import { PAGE_BLOCKS } from './page-blocks';
import { continueSection, showPart, showSection } from './shown-part';
import { StartLine } from './StartLine';
import type { StartingText } from './starting-texts';
import { WithTextColors } from './TextColors';
import { createTextSteps } from './text-steps';

/** Ctrl+Z and its opposite, when it is the turn of a step that has also changed something else. */
const takesStep = (event: KeyboardEvent, steps: ReturnType<typeof createAppSteps>): boolean => {
  const pressed = keyOf(event);
  if (pressed === SHORTCUTS.undo.keys) return steps.undo();
  return [SHORTCUTS.redo.keys, 'mod+y'].includes(pressed) && steps.redo();
};

const syntaxHighlighter = SyntaxHighlightingExtension({ createHighlighter: getHighlighter });

export interface BlockEditorProps {
  /** The concept whose text it is. */
  ownerId: Id;
  /** The stored content, or null while nothing is stored. What others write into it is shown. */
  stored: readonly DocBlock[] | null;
  /** `basedOn` is the stored content that the change was made to. */
  onChange: (blocks: DocBlock[], basedOn: readonly DocBlock[]) => void;
  /** Starts at the first letter, or behind the last one to go on with the text. */
  autoFocus?: boolean | 'end';
  /** Whether an empty text says what it can start with. */
  offersTemplates?: boolean;
  /** What else changes when the text is started with a template. */
  onStart?: ((tx: Tx, template: StartingText) => void) | undefined;
  /** The heading of the only section that is shown, and can be changed. */
  onlySection?: Id | null | undefined;
  /** Shows the text in the same way, but it cannot be changed. */
  isReadOnly?: boolean | undefined;
  /** More for the menu of a block. */
  blockActions?: BlockActions | undefined;
  /** The same at once and even if nothing is in it, for what is made in the text together with records. Says where it is stored. */
  onStore: (blocks: DocBlock[], basedOn: readonly DocBlock[]) => Id;
  placeholder: string;
  /** Ends typing before the editor is there, and returns what was typed. */
  takeTyped: () => string;
}

/** For what lives as long as the editor and calls something later: it gets what was true in the last render. */
function createHolder<T>(first: T): { get: () => T; set: (next: T) => void } {
  let present = first;
  return {
    get: () => present,
    set: (next) => {
      present = next;
    },
  };
}

/** The rich-text editor. It fails with content that its schema does not know, see SafeEditor. */
export function BlockEditor({
  ownerId,
  stored,
  onChange,
  autoFocus,
  offersTemplates,
  onStart,
  onlySection = null,
  isReadOnly = false,
  blockActions,
  onStore,
  placeholder,
  takeTyped,
}: BlockEditorProps) {
  const theme = useResolvedTheme();
  const follow = useFollowLink();
  /** For handlers that the editor keeps from the first rendering on. */
  const [latest] = useState(() =>
    createHolder({
      follow,
      save: () => {},
      flush: () => {},
      store: (): Id => {
        throw new Error('The editor is not there yet');
      },
    }),
  );

  const editor: DocumentEditor = useCreateBlockNote({
    schema,
    extensions: [syntaxHighlighter, keepOutsideText, showPart, showNotes, keepWordsAhead],
    initialContent: stored?.length ? toEditor(stored) : undefined,
    uploadFile: async (file, blockId) => {
      const url = addAttachment(file);
      if (blockId) continueBelow(editor, blockId, url);
      return url;
    },
    resolveFileUrl: resolveAttachmentUrl,
    placeholders: { default: placeholder, emptyDocument: placeholder },
    links: {
      isValidLink: (href) => /^(https?:|mailto:|\/)/.test(href),
      onClick: (event) => {
        const href = (event.target as Element).closest('a')?.getAttribute('href');
        if (href) latest.get().follow(href, event);
      },
    },
    pasteHandler: ({ event, editor: target, defaultPasteHandler }) => {
      if (!insertImageFile(event, target) && !pasteDrawings(event, target)) {
        const paste = () => pasteContent(event, target, defaultPasteHandler);
        finishBeforeLeaving(storeInsertedImages(target, paste, () => latest.get().save()));
      }
      return true;
    },
    dropCursor: columnDropCursor,
    tables: { headers: true, cellBackgroundColor: true, cellTextColor: true, splitCells: true },
  });

  // Before the first picture, so that the others are never seen.
  useLayoutEffect(() => showSection(editor, onlySection), [editor, onlySection]);

  const goOnTyping = useEffectEvent(() => {
    const typed = takeTyped();
    if (typed) typeInto(editor, typed);
  });
  useEffect(() => {
    if (!autoFocus) return;
    // Behind a drawing there is no line to go on in, and opening a text must not change it.
    if (autoFocus === 'end') continueLastLine(editor);
    else editor.focus();
    goOnTyping();
  }, [editor, autoFocus]);

  /**
   * The content that this editor and the stored document last had in common. After saving that is
   * what was sent, even if it was combined with text from elsewhere: text that is not shown here
   * yet must not look as if it had been deleted here.
   */
  const synced = useRef(stored ?? []);
  const readEditor = () => fromEditor(editor.document);
  const save = useDebouncedCallback(() => {
    const basedOn = synced.current;
    const blocks = readEditor();
    synced.current = blocks;
    onChange(blocks, basedOn);
  }, UI.documentSaveDelay);

  const store = (): Id => {
    save.cancel();
    const basedOn = synced.current;
    const blocks = readEditor();
    synced.current = blocks;
    return onStore(blocks, basedOn);
  };
  useEffect(() => {
    latest.set({ follow, save: save.call, flush: save.flush, store });
  });
  const [appSteps] = useState(() => createAppSteps(editor, () => latest.get().flush()));
  const [steps] = useState(() =>
    createTextSteps(editor, appSteps, { ownerId, store: () => latest.get().store() }),
  );
  const [notes] = useState(() =>
    createNotes(editor, {
      steps,
      save: () => {
        // As above: a note can still be written when the page has just disappeared.
        latest.get().save();
        latest.get().flush();
      },
    }),
  );
  useLayoutEffect(() => () => notes.close(), [notes]);

  const show = useEffectEvent((blocks: readonly DocBlock[]) => {
    if (isSame(blocks, synced.current)) return;
    const hasDraft = save.cancel();
    // What was typed since the last save must survive, too.
    if (hasDraft) {
      showOutsideChange(editor, mergeBlocks(synced.current, readEditor(), blocks));
    } else {
      showOutsideChange(editor, blocks, findWaitingLine(editor, synced.current));
    }
    // Replacing counts as a change for the editor, but there is only something to save for a
    // draft. Two editors of the same document would otherwise keep each other saving.
    save.cancel();
    synced.current = blocks;
    if (hasDraft) save.call();
  });
  useEffect(() => {
    // While nothing is stored, there is nothing to show either.
    if (stored) show(stored);
  }, [stored]);

  const startLine = useRef<HTMLDivElement>(null);
  // The room for that line stays when it disappears, or what is below would move with the first letter.
  const [startsEmpty] = useState(() => offersTemplates && isEmptyDocument(stored ?? []));

  return (
    <StepInTextContext value={appSteps.add}>
      <BlockNoteView
        editor={editor}
        theme={theme}
        editable={!isReadOnly}
        onChange={() => save.call()}
        onBlur={() => save.flush()}
        onPointerOver={(event) => {
          if (event.buttons === 0) notes.hover(event.target);
        }}
        onClickCapture={(event) => {
          if (!notes.click(event.target)) return;
          event.preventDefault();
          event.stopPropagation();
        }}
        onDropCapture={(event) => {
          if (isReadOnly) return;
          if (insertImageFile(event.nativeEvent, editor)) {
            event.preventDefault();
            event.stopPropagation();
          } else {
            // The editor gets the event after this handler.
            const insertion = new Promise((resolve) => setTimeout(resolve));
            finishBeforeLeaving(
              storeInsertedImages(
                editor,
                () => insertion,
                () => latest.get().save(),
              ),
            );
          }
        }}
        onMouseDownCapture={(event) => {
          if (isReadOnly) return;
          if (onlySection && (event.target as Element).matches('.bn-editor')) {
            const last = [
              ...event.currentTarget.querySelectorAll('.bn-block-outer:not(.doc-hidden)'),
            ].at(-1);
            if (last && event.clientY < last.getBoundingClientRect().bottom) return;
            continueSection(editor);
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          // The editor would add an empty line with each click below the text.
          const target = event.target as Element;
          if (!target.matches('.bn-trailing-block')) return;
          const column = target.closest<HTMLElement>('.bn-block-column')?.dataset.id;
          if (!continueLastLine(editor, column)) return;
          event.preventDefault();
          event.stopPropagation();
        }}
        onKeyDownCapture={(event) => {
          if (event.target !== editor.domElement) return;
          if (!event.nativeEvent.isComposing) renewCursor();
          if (startLine.current && keyOf(event.nativeEvent) === SHORTCUTS.startWith.keys) {
            startLine.current.querySelector('button')?.focus();
          } else if (!isReadOnly && keyOf(event.nativeEvent) === SHORTCUTS.addNote.keys) {
            notes.openSelected();
          } else if (isReadOnly || !takesStep(event.nativeEvent, appSteps)) {
            if (event.key !== 'Enter') return;
            // While Chinese is typed, for example, Enter chooses the characters.
            if (event.nativeEvent.isComposing) return;
            prepareEnter(editor);
            if (!openSelectedDrawing(editor, ownerId) && !openSelectedBlock(editor)) return;
          }
          event.preventDefault();
          event.stopPropagation();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Backspace') openAroundCursor(editor);
        }}
        slashMenu={false}
        formattingToolbar={false}
        linkToolbar={false}
        sideMenu={false}
        tableHandles={false}
        className={cn(
          'doc-editor',
          onlySection && 'doc-editor-part',
          startsEmpty && 'doc-editor-start',
        )}
        data-testid="document-editor"
      >
        {!isReadOnly && (
          <>
            <BlockMenu editor={editor} ownerId={ownerId} steps={steps} onInserted={save.flush} />
            <MentionMenu editor={editor} ownerId={ownerId} steps={steps} />
            <NotesContext value={notes}>
              <WithTextColors>
                <EditorToolbar />
                <TableHandlesController />
                <BlockActionsContext value={blockActions ?? null}>
                  <BlockHandle />
                </BlockActionsContext>
              </WithTextColors>
            </NotesContext>
            <LinkBar />
          </>
        )}
        {offersTemplates && !isReadOnly && (
          <StartLine
            editor={editor}
            steps={steps}
            pageOf={ownerId}
            onStart={onStart}
            ref={startLine}
          />
        )}
      </BlockNoteView>
    </StepInTextContext>
  );
}

/** Opens what the block that is selected as a whole leads to, as a click on it does. Returns false when there is none. */
function openSelectedBlock(editor: DocumentEditor): boolean {
  const block = selectedBlock(editor);
  if (!block || !PAGE_BLOCKS.find(block.type)?.opensWithEnter) return false;
  editor.domElement?.querySelector<HTMLElement>(`[data-id="${CSS.escape(block.id)}"] a`)?.click();
  return true;
}

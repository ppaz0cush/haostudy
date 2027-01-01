import { SuggestionMenu } from '@blocknote/core/extensions';
import {
  SuggestionMenuController,
  useBlockNoteEditor,
  type SuggestionMenuProps,
} from '@blocknote/react';
import { closeHistory } from '@tiptap/pm/history';
import type { Transaction } from '@tiptap/pm/state';
import { Plus } from 'lucide-react';
import { flushSync } from 'react-dom';
import { createNewConcept, transact, useEntities } from '@/data';
import { onOneLine, type Id } from '@/domain';
import { peekHref } from '@/navigation';
import { CONCEPT_WORDS, IS_NEW, IS_WIKI } from '@/shared/config/space';
import { cn } from '@/shared/lib/cn';
import { Kbd } from '@/shared/ui/Kbd';
import { wordsAt } from './editor-notes';
import type { DocumentEditor } from './editor-schema';
import { ItemIcon } from './ItemIcon';
import { continuesWord, mentionOptions, type MentionOption } from './mention-options';
import type { TextSteps } from './text-steps';

const TRIGGER = '@';
/** The editor refers to the list, and to its options, with these ids for screen readers. */
const LIST_ID = 'bn-suggestion-menu';

/** While somebody is looking for “CI/CD”, the “/” does not open the menu for blocks. */
export const isMentioning = (editor: DocumentEditor): boolean => {
  const menu = editor.getExtension(SuggestionMenu)?.store.state;
  return menu?.show === true && menu.triggerCharacter === TRIGGER;
};

/** Before a link is inserted: undo brings the “@” back then, and leaves alone what was typed just before. */
const startUndoStep = (editor: Pick<DocumentEditor, 'transact'>): void =>
  editor.transact((tr) => void closeHistory(tr));

/** Before the editor gets Enter. The open list, also the one for blocks, would take it even if nothing in it is chosen. */
export function prepareEnter(editor: DocumentEditor): void {
  const menu = editor.getExtension(SuggestionMenu);
  if (!menu?.store.state?.show) return;
  if (!document.querySelector(`#${LIST_ID} [aria-selected=true]`))
    flushSync(() => menu.closeMenu());
  else if (isMentioning(editor)) startUndoStep(editor);
}

/** Whether a list may open where the cursor is: not within “and/or” or an e-mail address, and not in code. */
export function startsWord({ selection }: Pick<Transaction, 'selection'>): boolean {
  const before = selection.$from.nodeBefore;
  const isCode = before?.marks.some(({ type }) => type.name === 'code');
  return !isCode && !continuesWord(before?.text ?? '');
}

/** The list behind “@”, which links the text to a concept or question. */
export function MentionMenu({
  editor,
  ownerId,
  steps,
}: {
  editor: DocumentEditor;
  ownerId: Id;
  steps: TextSteps;
}) {
  return (
    <SuggestionMenuController<(query: string) => Promise<MentionOption[]>>
      triggerCharacter={TRIGGER}
      shouldOpen={startsWord}
      getItems={async (query) => {
        const options = mentionOptions(query, useEntities.getState(), ownerId);
        // An empty list that is still open would take the next Enter.
        if (options.length === 0) editor.getExtension(SuggestionMenu)?.closeMenu();
        return options;
      }}
      onItemClick={(option) => {
        if (option.type === 'new' && IS_NEW) makeConceptOf(editor, option.title, steps);
        else if (option.type !== 'none') insertLink(editor, option, ownerId);
      }}
      suggestionMenuComponent={MentionOptions}
    />
  );
}

/** First the words, and then the concept of them: so the words stay when that is taken back. */
function makeConceptOf(editor: DocumentEditor, title: string, steps: TextSteps): void {
  const { from } = editor.prosemirrorState.selection;
  const text = onOneLine(title);
  editor.insertInlineContent([{ type: 'text', text, styles: editor.getActiveStyles() }], {
    updateSelection: true,
  });
  const words = wordsAt(editor.prosemirrorState.doc, { from, to: from + text.length });
  if (words) steps.makeConcept(words, '');
}

type Linkable = Exclude<MentionOption, { type: 'none' }>;

function insertLink(editor: DocumentEditor, option: Linkable, ownerId: Id): void {
  editor.insertInlineContent(
    [
      {
        type: 'link',
        href: hrefOfOption(option, ownerId),
        content: [
          { type: 'text', text: onOneLine(option.title), styles: editor.getActiveStyles() },
        ],
      },
    ],
    { updateSelection: true },
  );
}

/** Where it leads. A new one is created for that. */
const hrefOfOption = (option: Linkable, ownerId: Id): string =>
  peekHref(
    option.type === 'new'
      ? { type: 'concept', id: createInSameTopics(option.title, ownerId) }
      : option,
  );

function createInSameTopics(title: string, ownerId: Id): Id {
  const { concepts, questions } = useEntities.getState();
  const { topicIds, subpageIds } = concepts.get(ownerId) ?? questions.get(ownerId) ?? {};
  return transact({ label: `Create ${CONCEPT_WORDS.one}` }, (tx) =>
    // In the Wiki, one that a text mentions stays with it.
    createNewConcept(tx, { title, topicIds, ...(IS_WIKI && { subpageIds }) }),
  ).id;
}

function MentionOptions({ items, selectedIndex, onItemClick }: SuggestionMenuProps<MentionOption>) {
  const editor = useBlockNoteEditor();
  if (items.length === 0) return null;
  return (
    <div
      id={LIST_ID}
      role="listbox"
      aria-label="Link to"
      className="bn-suggestion-menu w-96 max-w-full overflow-y-auto rounded-lg bg-raised p-1 font-sans shadow-popup"
    >
      {items.map((option, index) =>
        option.type === 'none' ? null : (
          <div
            key={option.type === 'new' ? 'new' : option.id}
            id={`${LIST_ID}-item-${index}`}
            ref={(element) => {
              if (index === selectedIndex) element?.scrollIntoView({ block: 'nearest' });
            }}
            role="option"
            aria-selected={index === selectedIndex}
            onMouseDown={(event) => {
              // The cursor stays in the text.
              event.preventDefault();
              startUndoStep(editor);
            }}
            onClick={() => onItemClick?.(option)}
            className={cn(
              'flex min-h-7 items-center gap-2 rounded-md px-2 py-1 select-none hover:bg-hover',
              index === selectedIndex && 'bg-active hover:bg-active',
            )}
          >
            {option.type === 'new' ? (
              <>
                <Plus size={14} aria-hidden className="shrink-0 text-fg-muted" />
                <span className="flex-1 truncate">
                  Create “<strong className="font-medium">{option.title}</strong>”
                </span>
                {selectedIndex === 0 && index === 1 && items[0]?.type === 'none' && <Kbd>↓</Kbd>}
              </>
            ) : (
              <>
                <ItemIcon type={option.type} />
                <span title={option.title} className="flex-1 truncate">
                  {option.title}
                </span>
                {option.hint && (
                  <span className="max-w-28 shrink-0 truncate text-xs text-fg-faint">
                    {option.hint}
                  </span>
                )}
              </>
            )}
          </div>
        ),
      )}
    </div>
  );
}

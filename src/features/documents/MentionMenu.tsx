import { SuggestionMenu } from '@blocknote/core/extensions';
import {
  SuggestionMenuController,
  useBlockNoteEditor,
  type SuggestionMenuProps,
} from '@blocknote/react';
import { closeHistory } from '@tiptap/pm/history';
import { Plus } from 'lucide-react';
import { transact, useEntities } from '@/data';
import { createConcept, type Id } from '@/domain';
import { peekHref } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import type { DocumentEditor } from './editor-schema';
import { ItemIcon } from './ItemIcon';
import { continuesWord, mentionOptions, type MentionOption } from './mention-options';

const TRIGGER = '@';

/** While somebody is looking for “CI/CD”, the “/” does not open the menu for blocks. */
export const isMentioning = (editor: DocumentEditor): boolean => {
  const menu = editor.getExtension(SuggestionMenu)?.store.state;
  return menu?.show === true && menu.triggerCharacter === TRIGGER;
};

/** Before a link is inserted: undo brings the “@” back then, and leaves alone what was typed just before. */
export const startUndoStep = (editor: Pick<DocumentEditor, 'transact'>): void =>
  editor.transact((tr) => void closeHistory(tr));

/** The list behind “@”, which links the text to a concept or question. */
export function MentionMenu({ editor, ownerId }: { editor: DocumentEditor; ownerId: Id }) {
  return (
    <SuggestionMenuController<(query: string) => Promise<MentionOption[]>>
      triggerCharacter={TRIGGER}
      shouldOpen={({ selection }) => {
        const before = selection.$from.nodeBefore;
        const isCode = before?.marks.some(({ type }) => type.name === 'code');
        return !isCode && !continuesWord(before?.text ?? '');
      }}
      getItems={async (query) => {
        const options = mentionOptions(query, useEntities.getState(), ownerId);
        // An empty list that is still open would take the next Enter.
        if (options.length === 0) editor.getExtension(SuggestionMenu)?.closeMenu();
        return options;
      }}
      onItemClick={(option) => insertLink(editor, option, ownerId)}
      suggestionMenuComponent={MentionOptions}
    />
  );
}

function insertLink(editor: DocumentEditor, option: MentionOption, ownerId: Id): void {
  const target =
    option.type === 'new'
      ? { type: 'concept' as const, id: createInSameTopics(option.title, ownerId) }
      : option;
  editor.insertInlineContent(
    [
      {
        type: 'link',
        href: peekHref(target),
        content: [{ type: 'text', text: option.title, styles: editor.getActiveStyles() }],
      },
    ],
    { updateSelection: true },
  );
}

function createInSameTopics(title: string, ownerId: Id): Id {
  const { concepts, questions } = useEntities.getState();
  const topicIds = (concepts.get(ownerId) ?? questions.get(ownerId))?.topicIds;
  return transact({ label: 'Create concept' }, (tx) => createConcept(tx, { title, topicIds })).id;
}

function MentionOptions({ items, selectedIndex, onItemClick }: SuggestionMenuProps<MentionOption>) {
  const editor = useBlockNoteEditor();
  if (items.length === 0) return null;
  return (
    <div
      id="bn-suggestion-menu"
      role="listbox"
      aria-label="Link to"
      className="bn-suggestion-menu w-96 max-w-full overflow-y-auto rounded-lg bg-raised p-1 font-sans shadow-popup"
    >
      {items.map((option, index) => (
        <div
          key={option.type === 'new' ? 'new' : option.id}
          // The editor names the selected option with this id for screen readers.
          id={`bn-suggestion-menu-item-${index}`}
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
              <span className="truncate">
                Create “<strong className="font-medium">{option.title}</strong>”
              </span>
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
      ))}
    </div>
  );
}

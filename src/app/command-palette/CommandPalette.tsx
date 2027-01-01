import { Search } from 'lucide-react';
import {
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createStore, useStore } from 'zustand';
import {
  readSearchDefault,
  useEntities,
  useItemsOnBoards,
  useSearchDefault,
  type ItemsOnBoards,
} from '@/data';
import {
  EMPTY_SEARCH_FILTER,
  isSameSearch,
  isSearchFiltered,
  narrowsSearch,
  withAllBelow,
  type SearchFilter,
} from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Loading } from '@/shared/ui/feedback';
import { FilterRow } from './FilterRow';
import { ResultRow, type Result } from './ResultRow';
import * as ofOld from './results';
import * as ofNew from './results-in-new';
import { useTextSearch, type TextSearch } from './text-search';

/** In Tech and Life, everything is a concept. */
const { useTextResults, useTitleResults } = IS_NEW ? ofNew : ofOld;

/** With a topic, everything below it is meant as well. The same object until something changes, because the texts are asked for again when it does. */
function useWholeTopics(filter: SearchFilter): SearchFilter {
  const topics = useEntities((state) => state.topics);
  return useMemo(
    () =>
      filter.topicIds.length > 0
        ? { ...filter, topicIds: [...withAllBelow(topics.values(), filter.topicIds)] }
        : filter,
    [topics, filter],
  );
}

/** Finds everything by name, then by what is written in it, and runs commands. Filters leave out what somebody does not look for. */
export default function CommandPalette({ onClose }: { onClose: () => void }) {
  const [input, setInput] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  // Closing the search forgets them.
  const [filters] = useState(() =>
    // Tech and Life have no saved filters.
    createStore<SearchFilter>(
      () => (IS_NEW ? null : readSearchDefault()?.filters) ?? EMPTY_SEARCH_FILTER,
    ),
  );
  const filter = useWholeTopics(useStore(filters));
  const preset = useSearchDefault();
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // Typing stays responsive while results for a large workspace are ranked.
  const query = useDeferredValue(input.trim());
  const onBoards = useItemsOnBoards(filter.boardIds);
  const { results: titles, total } = useTitleResults({
    query,
    filter,
    onBoards: onBoards.ids,
    // Whoever begins with a template every time has not left the commands out just now.
    hasCommands:
      !narrowsSearch(filter) || (preset !== null && isSameSearch(filter, preset.filters)),
  });
  const texts = useTextSearch(query, filter);
  const inTexts = useTextResults(texts, titles);
  // Those in texts arrive later, so they come last: nothing that somebody has seen already may move. For the same reason, there is
  // nothing to see before it is known what is on the boards.
  const results = onBoards.isLoading ? [] : [...titles, ...inTexts];
  const index = Math.max(
    0,
    results.findIndex(({ id }) => id === activeId),
  );

  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const run = (result: Result | undefined, newTab: boolean) => {
    if (!result) return;
    onClose();
    // Let the dialog return the focus first; the action may move it again.
    setTimeout(() => result.run(newTab));
  };

  const isCurrent = query === input.trim() && !onBoards.isLoading;
  /**
   * Enter was pressed while the list was still that of the words before, or not there yet. The first one there is something else, such as a command. It
   * counts once, and only for what was asked for at that moment: otherwise, something would open much later without a key.
   */
  const early = useRef<{ newTab: boolean }>(null);
  const runEarly = useEffectEvent(() => {
    const enter = early.current;
    early.current = null;
    if (enter) run(results[index], enter.newTab);
  });
  useEffect(() => {
    if (isCurrent) runEarly();
  }, [isCurrent]);
  useEffect(() => filters.subscribe(() => void (early.current = null)), [filters]);

  const searchEverything = () => filters.setState(EMPTY_SEARCH_FILTER);
  useShortcut(SHORTCUTS.searchEverything.keys, searchEverything, { inInputs: true });
  useEffect(() => {
    // A button that has removed a filter is gone, and the focus with it.
    if (document.activeElement === document.body) field.current?.focus();
  });

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Search and commands"
      hideTitle
      className="w-[min(38rem,calc(100vw-2rem))]"
    >
      <div className="flex items-center gap-2.5 border-b border-line px-3.5">
        <Search size={16} aria-hidden className="text-fg-faint" />
        <input
          ref={field}
          autoFocus
          role="combobox"
          aria-label="Search"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={`${listId}-${index}`}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search everything you have written, or run a command"
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setActiveId(null);
            early.current = null;
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const step = event.key === 'ArrowDown' ? 1 : -1;
              const next = results[(index + step + results.length) % Math.max(1, results.length)];
              setActiveId(next?.id ?? null);
            } else if (event.key === 'Enter') {
              event.preventDefault();
              const newTab = event.ctrlKey || event.metaKey;
              if (isCurrent) run(results[index], newTab);
              else early.current = { newTab };
            }
          }}
          className="h-11 min-w-0 flex-1 bg-transparent text-lg outline-none"
        />
        {texts?.isPending && (
          <Loading key={query} label="Searching texts…" className="p-0 [animation-delay:0.6s]" />
        )}
      </div>
      <FilterRow filters={filters} field={field} onClear={searchEverything} />
      <div className="min-h-0 overflow-y-auto p-1.5">
        <div ref={list} id={listId} role="listbox" aria-label="Results">
          {results.map((result, position) => (
            <div key={result.id}>
              {results[position - 1]?.group !== result.group && (
                <div className="px-2 pt-2 pb-1 text-xs font-medium text-fg-faint">
                  {result.group}
                </div>
              )}
              <ResultRow
                id={`${listId}-${position}`}
                result={result}
                isActive={position === index}
                onActivate={() => setActiveId(result.id)}
                onChoose={(newTab) => run(result, newTab)}
              />
            </div>
          ))}
        </div>
        {onBoards.isLoading && <Loading label="Loading what is on the board…" className="p-4" />}
        {results.length === 0 && !onBoards.isLoading && onBoards.failed.length === 0 && (
          <NothingFound
            query={query}
            texts={texts}
            onSearchEverything={isSearchFiltered(filter) ? searchEverything : null}
          />
        )}
      </div>
      <UnknownBoards {...onBoards} />
      {texts?.problem && <Status>Texts cannot be searched now. {texts.problem}</Status>}
      {total !== null && results.length > 0 && <Status>{plural(total, 'result')} in all</Status>}
    </Dialog>
  );
}

interface NothingFoundProps {
  query: string;
  texts: TextSearch | null;
  /** Null when no filter is on. */
  onSearchEverything: (() => void) | null;
}

/** Says so as soon as it is certain. */
function NothingFound({ query, texts, onSearchEverything }: NothingFoundProps) {
  const hadNothing = texts?.page?.total === 0 && query.startsWith(texts.query);
  if (texts?.isPending && !hadNothing && !texts.problem) return null;
  const what = texts?.problem ? `No title or name has “${query}”` : `Nothing found for “${query}”`;
  if (!onSearchEverything) return <p className="px-2.5 py-4 text-fg-faint">{what}.</p>;
  return (
    <div className="flex items-center gap-3 px-2.5 py-3 text-fg-faint">
      <p className="min-w-0 flex-1 wrap-anywhere">
        {query ? `${what} with these filters.` : 'Nothing fits these filters.'}
      </p>
      <Button size="sm" onClick={onSearchEverything}>
        Search everything
      </Button>
    </div>
  );
}

/** Without a connection, nobody knows what is on a board that is a drawing. */
function UnknownBoards({ failed, retry }: Pick<ItemsOnBoards, 'failed' | 'retry'>) {
  const boards = useEntities((state) => state.boards);
  if (failed.length === 0) return null;
  const names = failed.map((id) => `“${boards.get(id)?.name}”`).join(', ');
  return (
    <Status>
      <span className="min-w-0 flex-1 wrap-anywhere">
        What is on {names} could not be loaded, so it cannot be used as a filter now.
      </span>
      <Button size="sm" onClick={retry}>
        Try again
      </Button>
    </Status>
  );
}

const Status = ({ children }: { children: ReactNode }) => (
  <div
    role="status"
    className="flex shrink-0 items-center gap-3 border-t border-line px-3.5 py-2 text-xs text-fg-muted"
  >
    {children}
  </div>
);

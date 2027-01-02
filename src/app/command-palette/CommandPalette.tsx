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
import { useEntities } from '@/data';
import {
  EMPTY_SEARCH_FILTER,
  isSearchFiltered,
  narrowsSearch,
  withAllBelow,
  type SearchFilter,
} from '@/domain';
import { plural } from '@/shared/lib/format';
import { keyOf, SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Loading } from '@/shared/ui/feedback';
import { FilterRow } from './FilterRow';
import { ResultRow, type Result } from './ResultRow';
import { textLimit, useTextResults, useTitleResults } from './results';
import { useTextSearch, type TextSearch } from './text-search';

/** What to do with a result, and whether in a tab of its own. */
interface Choice {
  what: 'run' | 'explore';
  newTab: boolean;
}

const NOTHING_MORE = { names: 0, texts: 0 };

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
  /** How often he has asked for more, for these words and filters. */
  const [more, setMore] = useState(NOTHING_MORE);
  // Closing the search forgets them.
  const [filters] = useState(() => createStore<SearchFilter>(() => EMPTY_SEARCH_FILTER));
  const filter = useWholeTopics(useStore(filters));
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // Typing stays responsive while results for a large workspace are ranked.
  const query = useDeferredValue(input.trim());
  const { results: titles, total } = useTitleResults({
    query,
    filter,
    hasCommands: !narrowsSearch(filter),
    more: more.names,
    onMore: () => setMore({ ...more, names: more.names + 1 }),
  });
  const texts = useTextSearch(query, filter, textLimit(more.texts));
  const inTexts = useTextResults(texts, titles, () => setMore({ ...more, texts: more.texts + 1 }));
  // Those in texts arrive later, so they come last: nothing that somebody has seen already may move.
  const results = [...titles, ...inTexts];
  const chosen = results.findIndex(({ id }) => id === activeId);
  const index = Math.max(0, chosen);

  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const choose = (result: Result | undefined, { what, newTab }: Choice) => {
    const action = result?.[what];
    if (!action) return;
    if (result.isMore) {
      // The next ones come behind the last one that he has seen.
      setActiveId(results[results.indexOf(result) - 1]?.id ?? null);
      field.current?.focus();
      return action(false);
    }
    onClose();
    // Let the dialog return the focus first; the action may move it again.
    setTimeout(() => action(newTab));
  };

  /** Without a name that fits, the first one is from the texts, and those can still be the ones for the words before. What he has chosen in the list himself is what he means. */
  const isWaiting = texts?.isPending === true && titles.length === 0 && chosen < 0;
  const isCurrent = query === input.trim() && !isWaiting;
  /**
   * Enter was pressed while the list was still that of the words before, or not there yet. The first one there is something else, such as a command. It
   * counts once, and only for what was asked for at that moment: otherwise, something would open much later without a key.
   */
  const early = useRef<Choice>(null);
  const runEarly = useEffectEvent(() => {
    const choice = early.current;
    early.current = null;
    if (choice) choose(results[index], choice);
  });
  useEffect(() => {
    if (isCurrent) runEarly();
  }, [isCurrent]);
  useEffect(
    () =>
      filters.subscribe(() => {
        early.current = null;
        setMore(NOTHING_MORE);
      }),
    [filters],
  );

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
            setMore(NOTHING_MORE);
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
              const isExplore = keyOf(event.nativeEvent) === SHORTCUTS.exploreResult.keys;
              const choice: Choice = {
                what: isExplore ? 'explore' : 'run',
                newTab: event.ctrlKey || event.metaKey,
              };
              if (isCurrent) choose(results[index], choice);
              else early.current = choice;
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
                onChoose={(newTab) => choose(result, { what: 'run', newTab })}
                onExplore={(newTab) => choose(result, { what: 'explore', newTab })}
              />
            </div>
          ))}
        </div>
        {results.length === 0 && (
          <NothingFound
            query={query}
            texts={texts}
            onSearchEverything={isSearchFiltered(filter) ? searchEverything : null}
          />
        )}
      </div>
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

const Status = ({ children }: { children: ReactNode }) => (
  <div
    role="status"
    className="flex shrink-0 items-center gap-3 border-t border-line px-3.5 py-2 text-xs text-fg-muted"
  >
    {children}
  </div>
);

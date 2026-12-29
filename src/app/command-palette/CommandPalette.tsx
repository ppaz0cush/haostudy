import { Search } from 'lucide-react';
import {
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Dialog } from '@/shared/ui/Dialog';
import { Loading } from '@/shared/ui/feedback';
import { ResultRow, type Result } from './ResultRow';
import { useTextResults, useTitleResults } from './results';
import { useTextSearch, type TextSearch } from './text-search';

/** Finds everything by name, then by what is written in it, and runs commands. */
export default function CommandPalette({ onClose }: { onClose: () => void }) {
  const [input, setInput] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const listId = useId();
  const list = useRef<HTMLDivElement>(null);
  // Typing stays responsive while results for a large workspace are ranked.
  const query = useDeferredValue(input.trim());
  const titles = useTitleResults(query);
  const texts = useTextSearch(query);
  // They arrive later, so they come last: nothing that somebody has seen already may move.
  const results = [...titles, ...useTextResults(texts, titles)];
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

  /** Enter was pressed while the list was still that of the words before. The first one there is something else, such as a command. */
  const [waiting, setWaiting] = useState<{ newTab: boolean } | null>(null);
  const isCurrent = query === input.trim();
  const runFirst = useEffectEvent((newTab: boolean) => run(results[index], newTab));
  useEffect(() => {
    if (waiting && isCurrent) runFirst(waiting.newTab);
  }, [waiting, isCurrent]);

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
            setWaiting(null);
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
              else setWaiting({ newTab });
            }
          }}
          className="h-11 min-w-0 flex-1 bg-transparent text-lg outline-none"
        />
        {texts?.isPending && (
          <Loading key={query} label="Searching texts…" className="p-0 [animation-delay:0.6s]" />
        )}
      </div>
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
        {results.length === 0 && <NothingFound query={query} texts={texts} />}
      </div>
      {texts?.problem && (
        <p role="status" className="border-t border-line px-3.5 py-2 text-xs text-fg-muted">
          Texts cannot be searched now. {texts.problem}
        </p>
      )}
    </Dialog>
  );
}

/** Says so as soon as it is certain. */
function NothingFound({ query, texts }: { query: string; texts: TextSearch | null }) {
  if (texts?.problem) return <Note>No title or name has “{query}”.</Note>;
  const hadNothing = texts?.page?.total === 0 && query.startsWith(texts.query);
  if (texts?.isPending && !hadNothing) return null;
  return <Note>Nothing found for “{query}”.</Note>;
}

const Note = ({ children }: { children: ReactNode }) => (
  <p className="px-2.5 py-4 text-fg-faint">{children}</p>
);

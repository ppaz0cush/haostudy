import { useState } from 'react';
import { onOneLine, rankByText } from '@/domain';
import { cn } from '@/shared/lib/cn';

interface Found {
  id: string;
  words: string;
}

/** Finds a node by its words or its note. Every result is shown on the canvas as it is chosen. */
export function FindOnGraph({
  nodes,
  onShow,
  onClose,
}: {
  nodes: readonly Found[];
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const results = query.trim()
    ? rankByText(nodes, query, ({ words }) => words, 8)
    : nodes.toSorted((a, b) => a.words.localeCompare(b.words)).slice(0, 8);
  const show = (index: number) => {
    const node = results[index];
    if (!node) return;
    setActive(index);
    onShow(node.id);
  };
  return (
    <div className="absolute top-14 right-3 z-20 w-72 overflow-hidden rounded-lg bg-raised shadow-popup">
      <input
        autoFocus
        role="combobox"
        aria-label="Find on this graph"
        aria-expanded
        aria-controls="found-on-graph"
        autoComplete="off"
        placeholder="Find on this graph"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape') onClose();
          else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            show((active + step + results.length) % Math.max(1, results.length));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            show(active);
            onClose();
          }
        }}
        onBlur={onClose}
        className="h-9 w-full bg-transparent px-3 outline-none"
      />
      <ul
        id="found-on-graph"
        role="listbox"
        className="max-h-72 overflow-y-auto border-t border-line p-1"
      >
        {results.length === 0 && <li className="px-2 py-1.5 text-fg-faint">Not on this graph</li>}
        {results.map(({ id, words }, index) => (
          <li
            key={id}
            role="option"
            aria-selected={index === active}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              show(index);
              onClose();
            }}
            className={cn(
              'flex h-7 items-center rounded-md px-2 hover:bg-active',
              index === active && 'bg-active',
            )}
          >
            <span className="truncate">{onOneLine(words)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

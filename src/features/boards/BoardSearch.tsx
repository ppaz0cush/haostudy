import { useState } from 'react';
import { rankByText, type Id } from '@/domain';
import type { ConceptNode } from '@/features/graph-canvas';
import { cn } from '@/shared/lib/cn';
import { Dot } from '@/shared/ui/Tag';

interface BoardSearchProps {
  nodes: readonly ConceptNode[];
  /** Moves the view to a node; called while browsing the results. */
  onShow: (nodeId: Id) => void;
  onClose: () => void;
}

/** Finds a concept on the current board. Every result is shown on the canvas as it is chosen. */
export function BoardSearch({ nodes, onShow, onClose }: BoardSearchProps) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const results = query.trim()
    ? rankByText(nodes, query, (node) => node.data.title, 8)
    : nodes.toSorted((a, b) => a.data.title.localeCompare(b.data.title)).slice(0, 8);

  const show = (index: number) => {
    const node = results[index];
    if (!node) return;
    setActive(index);
    onShow(node.id);
  };

  return (
    <div className="absolute top-3 right-3 z-20 w-72 overflow-hidden rounded-lg bg-raised shadow-popup">
      <input
        autoFocus
        role="combobox"
        aria-label="Find on this board"
        aria-expanded
        aria-controls="board-search-results"
        autoComplete="off"
        placeholder="Find on this board"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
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
        id="board-search-results"
        role="listbox"
        className="max-h-72 overflow-y-auto border-t border-line p-1"
      >
        {results.length === 0 && <li className="px-2 py-1.5 text-fg-faint">Not on this board</li>}
        {results.map((node, index) => (
          <li
            key={node.id}
            role="option"
            aria-selected={index === active}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              show(index);
              onClose();
            }}
            className={cn(
              'flex h-7 items-center gap-2 rounded-md px-2 hover:bg-active',
              index === active && 'bg-active',
            )}
          >
            <Dot tone={node.data.color} />
            <span className="truncate">{node.data.title}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

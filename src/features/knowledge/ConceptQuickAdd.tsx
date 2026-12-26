import { CornerDownLeft, Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { useEntities } from '@/data';
import { isSameName, rankByText, type Concept, type Id } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { Dot } from '@/shared/ui/Tag';

interface ConceptQuickAddProps {
  onPick: (concept: Concept) => void;
  /** Leave out to only allow existing concepts. */
  onCreate?: (title: string) => void;
  onCancel?: () => void;
  /** Short remark next to a suggestion, e.g. "on this board". */
  getHint?: (concept: Concept) => string | undefined;
  exclude?: ReadonlySet<Id>;
  placeholder?: string;
  className?: string;
}

const MAX_SUGGESTIONS = 7;

type Item = { kind: 'existing'; concept: Concept } | { kind: 'create' };

/**
 * Type a name and press Enter, or Shift+Enter for another line of it. Existing concepts are suggested to avoid
 * duplicates: one with the same name is preselected, otherwise Enter creates a new concept.
 */
export function ConceptQuickAdd({
  onPick,
  onCreate,
  onCancel,
  getHint,
  exclude,
  placeholder = 'Concept name',
  className,
}: ConceptQuickAddProps) {
  const concepts = useEntities((state) => state.concepts);
  const topics = useEntities((state) => state.topics);
  const [title, setTitle] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();

  const name = title.trim();
  const candidates = [...concepts.values()].filter(
    (concept) => concept.archivedAt === null && !exclude?.has(concept.id),
  );
  const matches = name
    ? rankByText(candidates, name, (concept) => concept.title, MAX_SUGGESTIONS)
    : [];
  const hasExactMatch = matches[0] && isSameName(matches[0].title, name);
  const existing: Item[] = matches.map((concept) => ({ kind: 'existing', concept }));
  const create: Item[] = onCreate && name ? [{ kind: 'create' }] : [];
  const items = hasExactMatch ? [...existing, ...create] : [...create, ...existing];

  const choose = (item: Item | undefined) => {
    if (!item) return;
    if (item.kind === 'existing') onPick(item.concept);
    else onCreate?.(name);
  };

  return (
    <div className={cn('w-72 overflow-hidden rounded-lg bg-raised shadow-popup', className)}>
      <textarea
        rows={1}
        autoFocus
        role="combobox"
        aria-label={placeholder}
        aria-expanded={items.length > 0}
        aria-controls={listId}
        aria-activedescendant={items.length > 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        value={title}
        onChange={(event) => {
          setTitle(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setActive((current) => (current + step + items.length) % Math.max(1, items.length));
          } else if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            choose(items[active]);
          } else if (event.key === 'Escape' && onCancel) {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
        }}
        className="block field-sizing-content max-h-[calc(5lh+1rem)] w-full resize-none bg-transparent px-3 py-2 outline-none"
      />
      {items.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="max-h-72 overflow-y-auto border-t border-line p-1"
        >
          {items.map((item, index) => {
            const isActive = index === active;
            const hint = item.kind === 'existing' ? getHint?.(item.concept) : undefined;
            const topic =
              item.kind === 'existing' ? topics.get(item.concept.topicIds[0] ?? '') : undefined;
            return (
              <li
                key={item.kind === 'existing' ? item.concept.id : 'create'}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={isActive}
                onPointerMove={() => setActive(index)}
                // Keep the focus in the field, so that blur handlers do not run first.
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(item)}
                className={cn(
                  'flex min-h-7 items-center gap-2 rounded-md px-2 py-0.5',
                  isActive && 'bg-active',
                )}
              >
                {item.kind === 'existing' ? (
                  <>
                    <Dot tone={topic?.color ?? 'gray'} />
                    <span className="flex-1 truncate">{item.concept.title}</span>
                    <span className="text-xs text-fg-faint">{hint ?? topic?.name}</span>
                  </>
                ) : (
                  <>
                    <Plus size={13} aria-hidden className="text-fg-muted" />
                    <span className="flex-1 truncate">
                      {hasExactMatch ? 'Create another' : 'Create'} “
                      <strong className="font-medium">{name}</strong>”
                    </span>
                    {isActive && <CornerDownLeft size={12} aria-hidden className="text-fg-faint" />}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

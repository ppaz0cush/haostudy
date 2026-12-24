import { Compass, Minus, Pin, Plus } from 'lucide-react';
import { useEntities } from '@/data';
import type { Id } from '@/domain';
import { plural } from '@/shared/lib/format';
import { Button, IconButton } from '@/shared/ui/Button';
import type { BoardView } from './board-view';

interface ViewBarProps {
  view: BoardView;
  shownCount: number;
  suggestionCount: number;
  onChange: (view: BoardView) => void;
  onExplore: (conceptId: Id) => void;
  onKeepAll: () => void;
  onClear: () => void;
}

/** Explains the current temporary view and leads back to the normal board. */
export function ViewBar({
  view,
  shownCount,
  suggestionCount,
  onChange,
  onExplore,
  onKeepAll,
  onClear,
}: ViewBarProps) {
  const concepts = useEntities((state) => state.concepts);
  if (view.kind === 'all' && suggestionCount === 0) return null;
  const [focusId] = view.kind === 'focus' ? view.conceptIds : [];
  const focusTitle =
    view.kind === 'focus' && view.conceptIds.length > 1
      ? plural(view.conceptIds.length, 'concept')
      : concepts.get(focusId ?? '')?.title;

  return (
    <div
      role="status"
      className="absolute top-3 left-1/2 z-10 flex h-9 max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-lg bg-raised pr-1.5 pl-3 whitespace-nowrap shadow-popup"
    >
      {view.kind === 'focus' && (
        <>
          <span className="truncate">
            Around <strong className="font-semibold">{focusTitle}</strong>
          </span>
          <span className="flex items-center rounded-md border border-line">
            <IconButton
              icon={Minus}
              size="sm"
              label="Fewer steps"
              disabled={view.hops <= 1}
              onClick={() => onChange({ ...view, hops: view.hops - 1 })}
            />
            <span className="min-w-12 text-center text-xs text-fg-muted">
              {plural(view.hops, 'step')}
            </span>
            <IconButton
              icon={Plus}
              size="sm"
              label="More steps"
              disabled={view.hops >= 6}
              onClick={() => onChange({ ...view, hops: view.hops + 1 })}
            />
          </span>
        </>
      )}
      {view.kind === 'unconnected' && (
        <span>
          {shownCount === 0
            ? 'Every concept here is connected'
            : `${plural(shownCount, 'concept')} without connections on this board`}
        </span>
      )}
      {view.kind !== 'all' && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => onChange({ ...view, hideOthers: !view.hideOthers })}
        >
          {view.hideOthers ? 'Show others' : 'Hide others'}
        </Button>
      )}
      {suggestionCount > 0 && (
        <>
          <span className="text-fg-muted">{plural(suggestionCount, 'suggestion')}</span>
          <Button size="sm" variant="ghost" icon={Pin} onClick={onKeepAll}>
            Keep all
          </Button>
        </>
      )}
      {focusId && view.kind === 'focus' && view.conceptIds.length === 1 && (
        <Button size="sm" variant="ghost" icon={Compass} onClick={() => onExplore(focusId)}>
          All boards
        </Button>
      )}
      <Button size="sm" onClick={onClear}>
        Back to board
      </Button>
    </div>
  );
}

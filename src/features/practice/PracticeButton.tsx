import { ChevronDown, GraduationCap } from 'lucide-react';
import { useEntities } from '@/data';
import { conceptsForPractice, TABLE_PRACTICE_ORDERS } from '@/domain';
import type { ShownTableView } from '@/features/tables';
import { Button } from '@/shared/ui/Button';
import { openPopover } from '@/shared/ui/overlays';
import { ORDER_LABELS } from './labels';
import { startPractice } from './running-practice';

/** Begins at once, in the order that the table view remembers. The arrow beside it changes that order. */
export function PracticeButton({ view }: { view: ShownTableView }) {
  const { conceptIds, practiceOrder } = view;
  const title = useTitle(view);
  const count = useCounts(conceptIds)[practiceOrder];
  if (conceptIds.length === 0) return null;
  return (
    <span className="inline-flex shrink-0">
      <Button
        icon={GraduationCap}
        disabled={count === 0}
        onClick={() => startPractice(title, conceptIds, practiceOrder)}
        className="rounded-r-none"
      >
        <span className="@max-md:sr-only">Practice</span>{' '}
        <span className="font-normal text-fg-muted tabular-nums">{count}</span>
      </Button>
      <Button
        aria-label={`Order: ${ORDER_LABELS[practiceOrder]}`}
        aria-haspopup="dialog"
        title={`Order: ${ORDER_LABELS[practiceOrder]}`}
        onClick={({ currentTarget }) =>
          openPopover(currentTarget, (close) => <OrderChoice view={view} onDone={close} />)
        }
        className="-ml-px rounded-l-none px-1"
      >
        <ChevronDown size={14} aria-hidden />
      </Button>
    </span>
  );
}

function OrderChoice({ view, onDone }: { view: ShownTableView; onDone: () => void }) {
  const counts = useCounts(view.conceptIds);
  const resting = counts.weak - counts.random;
  const descriptions = {
    random:
      resting > 0
        ? `For every day. Leaves out ${resting} that you have just practiced.`
        : 'For every day. Mixes everything.',
    weak: 'Before an interview. Begins with your weakest topic, and leaves nothing out.',
  };
  return (
    <div role="group" aria-label="Order" className="grid w-80 gap-0.5 p-1">
      {TABLE_PRACTICE_ORDERS.map((order) => (
        <button
          key={order}
          type="button"
          aria-pressed={order === view.practiceOrder}
          autoFocus={order === view.practiceOrder}
          onClick={() => {
            view.setPracticeOrder(order);
            onDone();
          }}
          className="rounded-md px-2.5 py-2 text-left outline-none hover:bg-hover focus-visible:bg-hover aria-pressed:bg-accent-soft"
        >
          <span className="block font-medium">
            {ORDER_LABELS[order]}: {counts[order]}
          </span>
          <span className="block text-fg-muted">{descriptions[order]}</span>
        </button>
      ))}
    </div>
  );
}

/** With its folder, because many table views are called “All” or “Questions”. */
function useTitle({ id, name }: ShownTableView): string {
  const folderId = useEntities((state) => state.tableViews.get(id ?? '')?.folderId);
  const folder = useEntities((state) => state.folders.get(folderId ?? '')?.name);
  return folder && folder !== name ? `${folder}, ${name}` : name;
}

function useCounts(conceptIds: ShownTableView['conceptIds']) {
  const concepts = useEntities((state) => state.concepts);
  const existing = conceptIds.flatMap((id) => concepts.get(id) ?? []);
  return { random: conceptsForPractice(existing, 'random').length, weak: existing.length };
}

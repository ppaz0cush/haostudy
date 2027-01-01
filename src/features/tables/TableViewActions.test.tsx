import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Lightbulb } from 'lucide-react';
import { beforeAll, expect, it, vi } from 'vitest';
import type { ShownTableView } from './table-actions';

/** What is plugged in depends on the workspace, which is known when the page is loaded. */
async function load() {
  window.history.replaceState(null, '', '/tech');
  vi.resetModules();
  return {
    ...(await import('./TableViewActions')),
    ...(await import('./table-actions')),
    ...(await import('@/features/concepts')),
    ...(await import('@/shared/ui/OverlayHost')),
  };
}
let app: Awaited<ReturnType<typeof load>>;
beforeAll(async () => void (app = await load()));

const view: ShownTableView = {
  id: 'tbv_1',
  name: 'Kafka',
  conceptIds: ['cpt_1', 'cpt_2'],
  practiceOrder: 'weak',
  setPracticeOrder: vi.fn(),
};
const given = { topicIds: ['top_1'] };

it('offers only what is plugged in', () => {
  const { TableViewActions } = app;
  render(<TableViewActions view={view} given={given} />);
  expect(screen.queryByRole('button')).toBeNull();
});

it('has the actions, which know the table view, and “+ New” with its entries', async () => {
  const { TableViewActions, OverlayHost, TABLE_ACTIONS, NEW_ENTRIES } = app;
  const start = vi.fn();
  TABLE_ACTIONS.plug([
    {
      id: 'practice',
      Button: ({ view: shown }) => (
        <button type="button" onClick={() => shown.setPracticeOrder('random')}>
          {`Practice ${shown.conceptIds.length}, ${shown.practiceOrder}`}
        </button>
      ),
    },
  ]);
  NEW_ENTRIES.plug([{ id: 'concept', label: 'Concept', icon: Lightbulb, start }]);
  render(
    <>
      <TableViewActions view={view} given={given} />
      <OverlayHost />
    </>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Practice 2, weak' }));
  expect(view.setPracticeOrder).toHaveBeenCalledWith('random');

  const button = screen.getByRole('button', { name: 'New' });
  await userEvent.click(button);
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Concept' }));
  expect(start).toHaveBeenCalledExactlyOnceWith(button, given);
});

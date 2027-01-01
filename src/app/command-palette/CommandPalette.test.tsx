import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { expect, it, vi } from 'vitest';
import { transact } from '@/data';
import { createConcept } from '@/domain';
import { useConnectedRouter } from '@/navigation';
import CommandPalette from './CommandPalette';

const onClose = vi.fn();

function App() {
  useConnectedRouter();
  return (
    <>
      <output>{useLocation().pathname}</output>
      <CommandPalette onClose={onClose} />
    </>
  );
}

it('leads from a concept to its exploration, with the button and with the key', async () => {
  const { id } = transact({ label: 'Create' }, (tx) => createConcept(tx, { title: 'Kafka' }));
  for (const explore of [
    async () => userEvent.click(screen.getByRole('button', { name: 'Explore Kafka' })),
    async () => userEvent.keyboard('{Alt>}{Enter}{/Alt}'),
  ]) {
    onClose.mockClear();
    const { unmount } = render(
      <MemoryRouter>
        <App />
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByRole('combobox', { name: 'Search' }), 'Kafka');
    await screen.findByRole('option', { name: /^Kafka/, selected: true });
    await explore();
    expect(await screen.findByText(`/explore/${id}`)).toBeDefined();
    expect(onClose).toHaveBeenCalledOnce();
    unmount();
  }
});

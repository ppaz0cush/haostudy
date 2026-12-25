import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { useShortcut } from '@/shared/shortcuts';
import { Segmented } from './controls';

it('is one stop for Tab, where the arrow keys choose', async () => {
  const onMove = vi.fn();
  function Page() {
    const [order, setOrder] = useState('weakest');
    useShortcut(['arrowleft', 'arrowright'], onMove);
    return (
      <>
        <Segmented
          label="Order"
          value={order}
          options={['weakest', 'mixed', 'oldest'].map((value) => ({ value, label: value }))}
          onValueChange={setOrder}
        />
        <button>Practice</button>
      </>
    );
  }
  const chosen = () => screen.getByRole('radio', { checked: true });
  render(<Page />);
  await userEvent.click(screen.getByRole('radio', { name: 'mixed' }));
  expect(chosen()).toHaveTextContent('mixed');
  screen.getByRole('button').focus();
  await userEvent.tab({ shift: true });
  expect(chosen()).toHaveFocus();
  await userEvent.keyboard('{ArrowRight}');
  expect(chosen()).toHaveTextContent('oldest');
  await userEvent.keyboard('{ArrowRight}');
  expect(chosen()).toHaveTextContent('weakest');
  expect(chosen()).toHaveFocus();
  expect(onMove).not.toHaveBeenCalled();
  await userEvent.tab();
  expect(screen.getByRole('button')).toHaveFocus();
});

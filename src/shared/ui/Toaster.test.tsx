import { act, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { toast } from './toast';
import { Toaster } from './Toaster';

it('a message without a button takes the button of the one that it replaces away', async () => {
  render(<Toaster />);
  act(() => toast({ id: 'x', title: 'One', action: { label: 'Copy', onClick: () => {} } }));
  await screen.findByRole('button', { name: 'Copy' });
  act(() => toast({ id: 'x', title: 'Two' }));
  await screen.findByText('Two');
  expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
  expect(screen.queryByText('One')).toBeNull();
});

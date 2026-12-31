import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Clock } from 'lucide-react';
import { expect, it } from 'vitest';
import { createStore } from 'zustand';
import { ANY_DATE, type DateFilter } from '@/domain';
import { live } from '../lib/live';
import { DateFilterButton } from './DateFilterButton';
import { OverlayHost } from './OverlayHost';

function open(value: DateFilter = ANY_DATE) {
  const store = createStore(() => ({ value }));
  render(
    <>
      <DateFilterButton
        icon={Clock}
        label="Modified"
        value={live(store, (state) => state.value)}
        onChange={(next) => store.setState({ value: next })}
      />
      <OverlayHost />
    </>,
  );
  return { chosen: () => store.getState().value };
}

it('says which of the last days are chosen, and forgets them', async () => {
  const { chosen } = open();
  await userEvent.click(screen.getByRole('button', { name: 'Filter by modified' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Last 7 days' }));
  expect(chosen()).toEqual({ type: 'last', days: 7 });
  expect(screen.getByRole('button', { name: 'Modified: Last 7 days' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Clear modified filter' }));
  expect(chosen()).toEqual(ANY_DATE);
});

it('says a number of days that only a program or an AI has chosen', () => {
  open({ type: 'last', days: 90 });
  expect(screen.getByRole('button', { name: 'Modified: Last 90 days' })).toBeInTheDocument();
});

it('takes two days, of which each can be missing', async () => {
  const { chosen } = open({ type: 'last', days: 7 });
  await userEvent.click(screen.getByRole('button', { name: /^Modified/ }));
  const type = (label: string, value: string) =>
    act(() => void fireEvent.change(screen.getByLabelText(label), { target: { value } }));
  await screen.findByLabelText('From');
  type('From', '2027-01-01');
  expect(chosen()).toEqual({ type: 'between', from: '2027-01-01', to: null });
  type('To', '2027-01-31');
  expect(chosen()).toEqual({ type: 'between', from: '2027-01-01', to: '2027-01-31' });
  expect(
    screen.getByRole('button', { name: 'Modified: Jan 1, 2027 – Jan 31, 2027' }),
  ).toBeInTheDocument();
  type('From', '');
  type('To', '');
  expect(chosen()).toEqual(ANY_DATE);
});

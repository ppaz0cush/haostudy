import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { useEntities } from '@/data';
import { transact, undo } from '@/data/transactions';
import { createTopic } from '@/domain';
import { TopicEditor } from './TopicEditor';

it('takes back every color that was tried with the arrow keys in one step', async () => {
  const onDone = vi.fn();
  const { id } = transact({ label: 'Create topic' }, (tx) =>
    createTopic(tx, { name: 'Kafka', color: 'green' }),
  );
  const colorNow = () => useEntities.getState().topics.get(id)?.color;
  render(<TopicEditor topicId={id} onDone={onDone} />);
  await userEvent.tab();
  expect(screen.getByRole('radio', { name: 'Green' })).toHaveFocus();
  await userEvent.keyboard('{ArrowRight}{ArrowRight}{ArrowDown}');
  expect(colorNow()).toBe('indigo');
  expect(undo()).toEqual({ label: 'Change topic color', done: true });
  expect(colorNow()).toBe('green');

  // Enter still finishes from the field, where it submits the form.
  await userEvent.type(screen.getByLabelText('Topic name'), '{Enter}');
  expect(onDone).toHaveBeenCalledOnce();
});

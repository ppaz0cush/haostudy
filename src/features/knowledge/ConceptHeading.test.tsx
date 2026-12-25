import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { addConcept } from '@/data/testing';
import { transact, undo } from '@/data/transactions';
import { deleteConcepts } from '@/domain';
import { ConceptHeading } from './ConceptHeading';

it('leaves no trace of a title that was typed for a concept that is deleted by then', async () => {
  const concept = addConcept('Redis');
  const { unmount } = render(<ConceptHeading concept={concept} />);
  await userEvent.type(screen.getByLabelText('Title'), ' Cluster');
  act(() => transact({ label: 'Delete concept' }, (tx) => deleteConcepts(tx, [concept.id])));
  unmount();
  expect(undo()).toEqual({ label: 'Delete concept', done: true });
});

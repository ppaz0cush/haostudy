import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useEntities } from '@/data';
import { replaceEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { addConcept } from '@/data/testing';
import { setConceptsArchived } from '@/domain';
import { transact } from '@/data/transactions';
import { ConceptQuickAdd } from './ConceptQuickAdd';

beforeEach(() => {
  replaceEntities(emptySnapshot().collections);
  addConcept('Rate Limiting');
  addConcept('Rate Limiting with Redis');
});

/** Types a name, presses Enter, and reports what was chosen. */
async function enter(name: string) {
  const onPick = vi.fn();
  const onCreate = vi.fn();
  render(<ConceptQuickAdd onPick={onPick} onCreate={onCreate} />);
  await userEvent.type(screen.getByRole('combobox'), `${name}{Enter}`);
  return {
    picked: onPick.mock.calls[0]?.[0].title as string | undefined,
    created: onCreate.mock.calls[0]?.[0] as string | undefined,
  };
}

describe('ConceptQuickAdd', () => {
  it('picks the existing concept when the name is the same', async () => {
    expect(await enter('rate limiting')).toEqual({ picked: 'Rate Limiting', created: undefined });
  });

  it('creates a concept when others are only similar, but shows them', async () => {
    const result = await enter('Rate Limit');
    expect(result).toEqual({ picked: undefined, created: 'Rate Limit' });
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('allows a second concept with the same name on purpose', async () => {
    const onCreate = vi.fn();
    render(<ConceptQuickAdd onPick={() => {}} onCreate={onCreate} />);
    await userEvent.type(screen.getByRole('combobox'), 'Rate Limiting');
    await userEvent.click(screen.getByRole('option', { name: /Create another/ }));
    expect(onCreate).toHaveBeenCalledWith('Rate Limiting');
  });

  it('does not suggest archived concepts', async () => {
    const [first] = useEntities.getState().concepts.keys();
    transact({ label: 'Archive' }, (tx) => setConceptsArchived(tx, [first!], true));
    expect(await enter('rate limiting')).toEqual({ picked: undefined, created: 'rate limiting' });
  });
});

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FoundPage } from '@/contract';
import { beginSearchWith, saveSearchTemplate } from '@/data';
import { replaceEntities } from '@/data/entity-store';
import type { DataGateway } from '@/data/gateway/types';
import { connectGateway } from '@/data/persistence';
import { SEARCH_SETTINGS } from '@/data/search-templates';
import { emptySnapshot } from '@/data/snapshot';
import { EMPTY_DRAWING, EMPTY_SEARCH_FILTER, type SearchFilter } from '@/domain';
import { OverlayHost } from '@/shared/ui/OverlayHost';
import CommandPalette from './CommandPalette';

const searchTexts = vi.fn<DataGateway['searchTexts']>();
const getContent = vi.fn<(table: string, id: string) => Promise<unknown>>();

const named = (id: string, name: string, more: object = {}) =>
  ({ id, name, title: name, topicIds: [], subpageIds: [], archivedAt: null, ...more }) as never;
const LINKS = { elements: [{ link: '/concepts/cpt_drawn' }] };
const DRAWING = { id: 'drw_1', content: { ...EMPTY_DRAWING, scene: LINKS } };

/** `open` is only in its text. */
const IN_A_TEXT: FoundPage = {
  items: [
    {
      type: 'concept',
      id: 'cpt_offset',
      title: 'Offset',
      archivedAt: null,
      description: '',
      foundIn: 'text',
      excerpt: 'an open door',
      blockId: null,
      noteOn: null,
      drawing: null,
    },
  ],
  total: 1,
  next: null,
};

beforeEach(() => {
  replaceEntities(
    emptySnapshot({
      topics: [named('top_kafka', 'Kafka')],
      subpages: [named('sub_later', 'Read later', { scope: 'concepts', parentId: null })],
      concepts: [
        named('cpt_offset', 'Offset', { topicIds: ['top_kafka'] }),
        named('cpt_open', 'Open addressing'),
        named('cpt_drawn', 'Drawn'),
        ...Array.from({ length: 30 }, (_, index) =>
          named(`cpt_${index}`, `Many ${index}`, { subpageIds: ['sub_later'] }),
        ),
      ],
      questions: [named('qst_open', 'Why is it open?', { topicIds: ['top_kafka'] })],
      boards: [
        named('brd_graph', 'A graph', { drawingIds: [] }),
        named('brd_drawn', 'A drawing', { drawingIds: ['drw_1'] }),
      ],
    }).collections,
  );
  SEARCH_SETTINGS.setState(
    Object.fromEntries(Object.keys(SEARCH_SETTINGS.getState()).map((name) => [name, null])),
  );
  searchTexts.mockReset().mockResolvedValue({ items: [], total: 0, next: null });
  getContent.mockReset().mockResolvedValue(DRAWING);
  connectGateway({ searchTexts, getContent } as unknown as DataGateway);
});

const user = userEvent.setup();
const saveTemplate = (name: string, filters: Partial<SearchFilter>) =>
  saveSearchTemplate({ id: 'sea_1', name, filters: { ...EMPTY_SEARCH_FILTER, ...filters } });

function openPalette() {
  const onClose = vi.fn();
  render(
    <MemoryRouter>
      <CommandPalette onClose={onClose} />
      <OverlayHost />
    </MemoryRouter>,
  );
  return onClose;
}
const field = () => screen.getByRole('combobox', { name: 'Search' });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
/** The titles of the results, in their order. */
const results = () =>
  screen.queryAllByRole('option').map((option) => option.querySelector('span')?.textContent);
const settled = () => act(async () => {});

async function choose(filter: string, option: string) {
  await user.click(button(new RegExp(`^(Filter by )?${filter}\\b`, 'i')));
  const role = filter === 'type' ? 'checkbox' : 'option';
  await user.click(await screen.findByRole(role, { name: new RegExp(option) }));
  await user.keyboard('{Escape}');
  await waitFor(() => expect(field()).toHaveFocus());
}

describe('the filters of the search', () => {
  it('leave out the commands, and one key brings everything back', async () => {
    openPalette();
    await user.type(field(), 'open');
    expect(results()).toEqual(
      expect.arrayContaining(['Open addressing', 'Why is it open?', 'Open settings']),
    );
    await choose('type', 'Questions');
    expect(results()).toEqual(['Why is it open?']);
    expect(field()).toHaveFocus();
    await user.keyboard('{Control>}{Shift>}{Backspace}{/Shift}{/Control}');
    expect(results()).toContain('Open settings');
    expect(field()).toHaveValue('open');
  });

  it('list what they leave without any words, and say how many there are', async () => {
    openPalette();
    await choose('page', 'Read later');
    expect(results()).toHaveLength(21);
    expect(screen.getByText('31 results in all')).toBeVisible();
    expect(screen.getByText('Concepts · 20 of 30')).toBeVisible();
    expect(searchTexts).not.toHaveBeenCalled();
  });

  it('say that nothing was found because of them, and offer to search everything', async () => {
    openPalette();
    await choose('topic', 'Kafka');
    await user.type(field(), 'addressing');
    expect(await screen.findByText(/^Nothing found for “addressing” with these/)).toBeVisible();
    await user.click(button('Search everything'));
    expect(results()).toEqual(['Open addressing']);
    expect(field()).toHaveFocus();
  });

  it('are asked for in texts as well, unless only titles are looked for', async () => {
    openPalette();
    await choose('topic', 'Kafka');
    await user.type(field(), 'door');
    await waitFor(() => expect(searchTexts).toHaveBeenCalled());
    expect(searchTexts.mock.lastCall?.[2]).toMatchObject({ topicIds: ['top_kafka'] });
    await settled();

    searchTexts.mockClear();
    await user.click(button('Titles only'));
    await user.type(field(), 's');
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(searchTexts).not.toHaveBeenCalled();
  });

  it('do not take the commands away when only titles are looked for', async () => {
    openPalette();
    await user.click(button('Titles only'));
    await user.type(field(), 'open sett');
    expect(results()).toEqual(['Open settings']);
  });

  it('are closed by Escape before the search is', async () => {
    const onClose = openPalette();
    await user.click(button(/^Filter by topic/));
    await screen.findByRole('option', { name: 'Kafka' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('option', { name: 'Kafka' })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(field()).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});

describe('a board that is a drawing', () => {
  it('is loaded before anything is said about it, and Enter waits for it', async () => {
    const { promise, resolve } = Promise.withResolvers<unknown>();
    getContent.mockReturnValue(promise);
    const onClose = openPalette();
    await choose('board', 'A drawing');
    expect(screen.getByText('Loading what is on the board…')).toBeInTheDocument();
    expect(results()).toEqual([]);
    expect(screen.queryByText(/^Nothing/)).toBeNull();
    await user.type(field(), 'draw{Enter}');
    expect(onClose).not.toHaveBeenCalled();
    resolve(DRAWING);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(results()).toEqual(['Drawn', 'A drawing']);
  });

  describe('and an Enter that came while it was loading', () => {
    const drawing = (id: string) =>
      named(`brd_${id}`, `Board ${id}`, { drawingIds: [`drw_${id}`] });
    /** Answers the oldest question for a drawing that has no answer yet. Each test has drawings of its own, because they stay loaded. */
    let answer: (content: Promise<unknown>) => Promise<void>;

    beforeEach(() => {
      const waiting: ((content: Promise<unknown>) => void)[] = [];
      getContent.mockImplementation(() => new Promise((resolve) => waiting.push(resolve)));
      answer = (content) => act(async () => waiting.shift()!(content));
      const concepts = [named('cpt_drawn', 'Drawn')];
      const boards = ['one', 'two', 'three', 'four'].map(drawing);
      replaceEntities(emptySnapshot({ concepts, boards }).collections);
    });

    const isLoading = () => screen.queryByText('Loading what is on the board…') !== null;
    const EMPTY = Promise.resolve({ ...DRAWING, content: EMPTY_DRAWING });

    it('opens nothing later, when there was nothing to open', async () => {
      const onClose = openPalette();
      await choose('board', 'Board one');
      await user.type(field(), 'drawn{Enter}');
      await answer(EMPTY);
      expect(await screen.findByText(/^Nothing found/)).toBeVisible();

      await choose('board', 'Board two');
      expect(isLoading()).toBe(true);
      await answer(Promise.resolve(DRAWING));
      expect(results()).toEqual(['Drawn']);
      expect(onClose).not.toHaveBeenCalled();
      await user.keyboard('{Enter}');
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('opens nothing after another try, when it could not be loaded', async () => {
      const onClose = openPalette();
      await choose('board', 'Board three');
      await user.type(field(), 'drawn{Enter}');
      await answer(Promise.reject(new Error('No connection')));
      await user.click(button('Try again'));
      expect(isLoading()).toBe(true);
      await answer(Promise.resolve(DRAWING));
      expect(results()).toEqual(['Drawn']);
      expect(onClose).not.toHaveBeenCalled();
    });

    it('is forgotten when the filters change', async () => {
      const onClose = openPalette();
      await choose('board', 'Board four');
      await user.type(field(), 'drawn{Enter}');
      await user.click(button('Clear filters'));
      expect(results()).toEqual(['Drawn']);
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});

it('says that a board cannot be a filter now, and tries again', async () => {
  replaceEntities(
    emptySnapshot({
      concepts: [named('cpt_drawn', 'Drawn')],
      boards: [named('brd_lost', 'A lost one', { drawingIds: ['drw_lost'] })],
    }).collections,
  );
  getContent.mockRejectedValue(new Error('No connection'));
  openPalette();
  await choose('board', 'A lost one');
  await user.type(field(), 'drawn');
  expect(await screen.findByText(/^What is on “A lost one” could not be loaded/)).toBeVisible();
  expect(screen.queryByText(/^Nothing/)).toBeNull();
  getContent.mockResolvedValue({ ...DRAWING, id: 'drw_lost' });
  await user.click(button('Try again'));
  await waitFor(() => expect(results()).toEqual(['Drawn']));
});

describe('the template that it begins with', () => {
  beforeEach(() => {
    saveTemplate('Kafka only', { topicIds: ['top_kafka'] });
    beginSearchWith('sea_1');
  });

  it('is on at once, and does not hide the commands', async () => {
    searchTexts.mockResolvedValue(IN_A_TEXT);
    openPalette();
    expect(button('Kafka only')).toHaveAttribute('aria-pressed', 'true');
    await user.type(field(), 'open');
    // After what has the words as a title, and before the texts, which come later.
    await waitFor(() => expect(results().at(-1)).toBe('Offset'));
    expect(results()[0]).toBe('Why is it open?');
    expect(results()).toContain('Open settings');
    expect(results()).not.toContain('Open addressing');
  });

  it('hides them when something was changed', async () => {
    openPalette();
    await choose('type', 'Concepts');
    expect(results()).toEqual(['Offset']);
    expect(button('Kafka only')).toHaveAttribute('aria-pressed', 'false');
  });

  it('still finds nothing instead of everything when what it names is gone', async () => {
    saveTemplate('Gone', { topicIds: ['top_gone'] });
    openPalette();
    expect(button('Topic: Deleted topic')).toBeVisible();
    await user.type(field(), 'addressing');
    expect(await screen.findByText(/^Nothing found/)).toBeVisible();
  });
});

it('saves the filters as a template, which can be renamed, replaced and deleted', async () => {
  openPalette();
  await choose('topic', 'Kafka');
  await user.click(button('Save as template…'));
  await user.type(await screen.findByLabelText('Template name'), 'Ôn tập 🚀{Enter}');
  const chip = await screen.findByRole('button', { name: 'Ôn tập 🚀' });
  expect(chip).toHaveAttribute('aria-pressed', 'true');

  await choose('type', 'Questions');
  expect(chip).toHaveAttribute('aria-pressed', 'false');
  await user.pointer({ keys: '[MouseRight]', target: chip });
  await user.click(
    await screen.findByRole('menuitem', { name: 'Replace with the present filters' }),
  );
  expect(chip).toHaveAttribute('aria-pressed', 'true');
  expect(results()).toEqual(['Why is it open?']);

  await user.pointer({ keys: '[MouseRight]', target: chip });
  await user.click(await screen.findByRole('menuitem', { name: 'Delete template' }));
  await waitFor(() => expect(chip).not.toBeInTheDocument());
  // The search that is open stays as it is.
  expect(results()).toEqual(['Why is it open?']);
});

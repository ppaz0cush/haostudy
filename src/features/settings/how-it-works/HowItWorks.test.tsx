import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeAll, expect, it, vi } from 'vitest';
import { ChapterList, HowItWorks } from './HowItWorks';

// This browser has no layout.
beforeAll(() => void (Element.prototype.scrollIntoView = vi.fn()));

const open = (hash = '') =>
  render(
    <MemoryRouter initialEntries={[`/settings/how-it-works${hash}`]}>
      <ChapterList />
      <HowItWorks />
    </MemoryRouter>,
  );

const wordsIn = (chapter: HTMLElement): number => {
  const texts = document.createTreeWalker(chapter, NodeFilter.SHOW_TEXT);
  let count = 0;
  while (texts.nextNode()) count += texts.currentNode.textContent!.match(/\p{L}+/gu)?.length ?? 0;
  return count;
};

it('stays short enough to find something within seconds', () => {
  open();
  const [diagram, ...others] = screen.getAllByRole('region');
  expect(diagram).toBe(screen.getByRole('region', { name: 'The words' }));
  expect(others.length).toBeLessThan(6);
  // Before a line is added, another one has to go.
  expect(others.reduce((sum, chapter) => sum + wordsIn(chapter), 0)).toBeLessThan(600);
});

it('says what a card of the diagram is when it is clicked', async () => {
  open();
  await userEvent.click(screen.getByRole('button', { name: /^Node/ }));
  expect(screen.getByRole('status').textContent).toMatch(/^Node: /);
});

it('leads from the address of a chapter that is gone to where its subject is now', () => {
  open('#lines');
  const present = screen.getByRole('link', { current: 'location' });
  expect(present.textContent).toBe('Signs');
});

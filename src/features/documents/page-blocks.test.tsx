import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Box } from 'lucide-react';
import { beforeAll, expect, it, vi } from 'vitest';
import type { BlockKind, DocBlock } from '@/domain';
import type { PageBlock, PageBlockProps } from './page-blocks';

/** What a feature would bring. */
const COUNTER: PageBlock = {
  id: 'counter',
  label: 'Counter',
  icon: Box,
  aliases: ['tally'],
  props: { count: 0, name: '' },
  Content: ({ props, pageOf, onChange }: PageBlockProps) => {
    const { count, name } = props;
    if (name === 'broken') throw new Error('It is broken.');
    return (
      <button
        type="button"
        disabled={!onChange}
        onClick={() => onChange?.({ count: Number(count) + 1 })}
      >
        {`${name} ${count} on ${pageOf}`}
      </button>
    );
  },
  inWords: ({ name }) => `Counter ${name}`,
};
const block = (props: DocBlock['props']): DocBlock => ({
  id: 'b_1',
  type: 'counter',
  props,
  children: [],
});

/** As the app does it: the blocks are there before the editor is loaded. */
async function load() {
  const { PAGE_BLOCKS } = await import('./page-blocks');
  PAGE_BLOCKS.plug([COUNTER]);
  return {
    ...(await import('./testing')),
    ...(await import('./DocumentReader')),
    ...(await import('./open-diagram')),
    ...(await import('./page-blocks')),
    ...(await import('@/domain')),
    ...(await import('@blocknote/react')),
  };
}
let app: Awaited<ReturnType<typeof load>>;
beforeAll(async () => {
  // jsdom has no layout, and the editor asks it where the mouse is.
  document.elementsFromPoint ??= () => [];
  window.history.replaceState(null, '', '/tech');
  vi.resetModules();
  app = await load();
});

it('a block that a feature brings is in the editor, and changes its properties there', async () => {
  const { openEditor, shown, BlockNoteViewRaw, TextPlaceContext } = app;
  // One that was stored before it had a count.
  const editor = openEditor([block({ name: 'Đếm' })]);
  editor.unmount();
  render(
    <TextPlaceContext value={{ ownerId: 'cpt_1', documentId: null }}>
      <BlockNoteViewRaw editor={editor as never} />
    </TextPlaceContext>,
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Đếm 0 on cpt_1' }));
  expect(await screen.findByRole('button', { name: 'Đếm 1 on cpt_1' })).toBeVisible();
  expect(shown(editor)[0]).toMatchObject({ type: 'counter', props: { name: 'Đếm', count: 1 } });
  act(() => void editor.undo());
  expect(shown(editor)[0]?.props).toMatchObject({ count: 0 });
});

it('it can be read without the editor, and an error in it stays in it', () => {
  const { DocumentReader } = app;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <DocumentReader
      blocks={[block({ name: 'A', count: 3 }), { ...block({ name: 'broken' }), id: 'b_2' }]}
    />,
  );
  expect(screen.getByRole('button', { name: 'A 3 on null' })).toBeDisabled();
  expect(screen.getByRole('alert')).toHaveTextContent('It is broken.');
});

it('a block that nobody brings here keeps the editor closed, wherever it is', () => {
  const { BLOCK_KINDS, findMissingBlocks, unknownContent } = app;
  const kinds = BLOCK_KINDS as Record<string, BlockKind>;
  Object.assign(kinds, {
    counter: { content: 'none', props: { name: 'text', count: 'number' }, isPluggedIn: true },
    question: { content: 'none', props: {}, isPluggedIn: true },
  });
  const question: DocBlock = { id: 'b_3', type: 'question', props: {}, children: [] };
  const text = [{ ...block({}), children: [question, question] }, question];
  // The domain knows it, and the editor has not got it.
  expect(unknownContent(text)).toEqual([]);
  expect(findMissingBlocks(text)).toEqual(['question']);
});

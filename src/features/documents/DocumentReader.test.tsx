import { defaultToggledState } from '@blocknote/core/blocks';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DataGateway } from '@/data/gateway/types';
import { connectGateway } from '@/data/persistence';
import type { DocBlock, DocInline, DocTable } from '@/domain';
import { DocumentReader } from './DocumentReader';
import { schema } from './editor-schema';

const words = (text: string, styles = {}): DocInline[] => [{ type: 'text', text, styles }];

let nextId = 0;
const block = (type: string, rest: Partial<DocBlock> = {}): DocBlock => ({
  id: `b${nextId++}`,
  type,
  props: {},
  children: [],
  ...rest,
});
const paragraph = (text: string) => block('paragraph', { content: words(text) });

const show = (...blocks: DocBlock[]) =>
  render(<DocumentReader blocks={blocks} />, { wrapper: MemoryRouter }).container;

/** The style as written. jsdom does not know the variables. */
const styleOf = ({ style }: HTMLElement) => ({
  color: style.color,
  backgroundColor: style.backgroundColor,
});

beforeEach(() => {
  // One file is stored. Everything else is missing, but what the document says about it is not.
  connectGateway({
    getContent: async () => undefined,
    getFile: async (id: string) => (id === 'att_1' ? new Blob() : undefined),
  } as unknown as DataGateway);
  URL.createObjectURL = () => 'blob:stored';
});

describe('every kind of block that can be written', () => {
  const contentOf: Record<string, DocBlock['content']> = {
    inline: words('Own text'),
    plain: words('Own text'),
    table: { type: 'tableContent', rows: [{ cells: [words('Own text')] }] },
  };

  it.each(Object.keys(schema.blockSpecs))('shows %s with what is nested below it', (type) => {
    const { content, propSchema } = schema.blockSchema[type as keyof typeof schema.blockSchema];
    const container = show(
      block(type, {
        props: 'caption' in propSchema ? { caption: 'Own text', url: 'https://example.org/x' } : {},
        content: contentOf[content],
        children: [paragraph('Nested text')],
      }),
    );
    if (type === 'divider') screen.getByRole('separator');
    else if (!type.startsWith('column')) expect(container).toHaveTextContent('Own text');
    expect(container).toHaveTextContent('Nested text');
    expect(container).not.toHaveTextContent('this version');
  });

  it('puts what is nested below a quote, not into it', () => {
    show(block('quote', { content: words('Quote'), children: [paragraph('Nested text')] }));
    expect(screen.getByRole('blockquote')).toHaveTextContent(/^Quote$/);
  });
});

describe('look', () => {
  it('shows the colors of words, and of blocks with everything below them', () => {
    show(
      block('paragraph', {
        content: words('Word', { textColor: 'red', backgroundColor: 'yellow' }),
      }),
      block('bulletListItem', {
        props: { textColor: 'blue', backgroundColor: 'gray' },
        content: words('Item'),
        children: [paragraph('Nested text')],
      }),
      block('quote', { props: { textColor: 'green' }, content: words('Quote') }),
    );
    expect(styleOf(screen.getByText('Word'))).toEqual({
      color: 'var(--doc-text-red)',
      backgroundColor: 'var(--doc-mark-yellow)',
    });
    const item = screen.getByRole('listitem');
    expect(styleOf(item)).toEqual({
      color: 'var(--doc-text-blue)',
      backgroundColor: 'var(--doc-mark-gray)',
    });
    expect(item).toHaveTextContent('Nested text');
    expect(styleOf(screen.getByRole('blockquote')).color).toBe('var(--doc-text-green)');
  });

  it('aligns text, but not what is nested below it', () => {
    show(
      block('heading', {
        props: { level: 2, textAlignment: 'center' },
        content: words('Title'),
        children: [paragraph('Nested text')],
      }),
      block('checkListItem', { props: { textAlignment: 'right' }, content: words('Task') }),
    );
    expect(screen.getByText('Title')).toHaveStyle({ textAlign: 'center' });
    expect(screen.getByText('Nested text')).not.toHaveStyle({ textAlign: 'center' });
    expect(screen.getByText('Task')).toHaveStyle({ textAlign: 'right' });
  });

  it('starts a numbered list where the first item says', () => {
    const item = (props: DocBlock['props']) =>
      block('numberedListItem', { props, content: words('Step') });
    show(item({ start: 4 }), item({}));
    expect(screen.getByRole('list')).toHaveAttribute('start', '4');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('shows header cells, merged cells and the look of a cell', () => {
    const table: DocTable = {
      type: 'tableContent',
      columnWidths: [200, null],
      headerRows: 1,
      headerCols: 1,
      rows: [
        {
          cells: [{ type: 'tableCell', content: words('Wide'), props: { colspan: 2, rowspan: 1 } }],
        },
        {
          cells: [
            words('Row title'),
            {
              type: 'tableCell',
              content: words('Tall'),
              props: {
                rowspan: 2,
                backgroundColor: 'pink',
                textColor: 'red',
                textAlignment: 'right',
              },
            },
          ],
        },
        { cells: [words('Last')] },
      ],
    };
    const container = show(block('table', { content: table }));
    expect(screen.getByRole('columnheader')).toHaveAttribute('colspan', '2');
    expect(screen.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual([
      'Row title',
      'Last',
    ]);
    const tall = screen.getByRole('cell');
    expect(tall).toHaveAttribute('rowspan', '2');
    expect(tall).toHaveStyle({ textAlign: 'right' });
    expect(styleOf(tall)).toEqual({
      color: 'var(--doc-text-red)',
      backgroundColor: 'var(--doc-mark-pink)',
    });
    expect(container.querySelector('col')).toHaveStyle({ width: '200px' });
  });

  it('takes the first column for headers, and not what comes first beside a cell from above', () => {
    const tall: DocTable['rows'][number]['cells'][number] = {
      type: 'tableCell',
      content: words('Postgres'),
      props: { rowspan: 2 },
    };
    const rows = [{ cells: [tall, words('fast')] }, { cells: [words('slow')] }];
    show(block('table', { content: { type: 'tableContent', headerCols: 1, rows } }));
    expect(screen.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(['Postgres']);
  });
});

describe('files', () => {
  it('can be saved under their name when stored, or opened, and say when they are gone', async () => {
    show(
      block('file', { props: { name: 'notes.txt', url: 'attachment:att_1' } }),
      block('file', { props: { name: 'paper.pdf', url: 'https://example.org/paper.pdf' } }),
      block('file', { props: { name: 'old.zip', url: 'attachment:att_gone' } }),
    );
    const stored = await screen.findByRole('link', { name: 'notes.txt' });
    expect(stored).toHaveAttribute('href', 'blob:stored');
    expect(stored).toHaveAttribute('download', 'notes.txt');
    const linked = await screen.findByRole('link', { name: 'paper.pdf' });
    expect(linked).toHaveAttribute('href', 'https://example.org/paper.pdf');
    expect(linked).toHaveAttribute('target', '_blank');
    await screen.findByText('old.zip is not available');
  });

  it('say why they could not be loaded, and can be asked for again', async () => {
    let isOffline = true;
    connectGateway({
      getFile: async () => {
        if (isOffline) throw new Error('The server cannot be reached.');
        return new Blob();
      },
    } as unknown as DataGateway);
    show(block('image', { props: { name: 'sơ đồ.png', url: 'attachment:att_2' } }));
    await screen.findByText('sơ đồ.png is not available');
    screen.getByText('The server cannot be reached.');
    isOffline = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('img', { name: 'sơ đồ.png' })).toHaveAttribute(
      'src',
      'blob:stored',
    );
  });
});

describe('content of a newer version', () => {
  it('names what it does not know, and shows its text and what is nested below it', () => {
    show(
      block('timeline', {
        props: { caption: 'About it' },
        content: words('Own text'),
        children: [paragraph('Nested text')],
      }),
    );
    const placeholder = screen.getByRole('note');
    expect(placeholder).toHaveTextContent('“timeline”');
    expect(placeholder).toHaveTextContent('Own text');
    expect(placeholder).toHaveTextContent('About it');
    screen.getByText('Nested text');
  });

  it('shows unknown content within a text', () => {
    const mention = { type: 'mention', props: {}, content: words('Ada') } as unknown as DocInline;
    const container = show(
      block('paragraph', { content: [...words('Ask '), mention, ...words(' first')] }),
    );
    expect(container).toHaveTextContent('Ask “mention” Ada first');
  });
});

describe('folded parts', () => {
  const part = block('toggleListItem', {
    id: 'b_part',
    content: words('Great'),
    children: [paragraph('A lock')],
  });
  beforeEach(() => localStorage.clear());

  it('are as open as the user has left them in the editor', () => {
    show(part);
    expect(screen.getByRole('group')).not.toHaveAttribute('open');
    cleanup();
    // The editor writes the same.
    defaultToggledState.set({ id: 'b_part' } as never, true);
    show(part);
    expect(screen.getByRole('group')).toHaveAttribute('open');
  });

  it('keep for the editor what is opened in the reader', () => {
    show(part);
    const folded = screen.getByRole<HTMLDetailsElement>('group');
    folded.open = true;
    fireEvent(folded, new Event('toggle'));
    expect(defaultToggledState.get({ id: 'b_part' } as never)).toBe(true);
  });

  it('are open where a text is looked through, which is not kept', () => {
    render(<DocumentReader blocks={[part]} showsEverything />, { wrapper: MemoryRouter });
    expect(screen.getByRole('group')).toHaveAttribute('open');
    expect(localStorage).toHaveLength(0);
  });
});

import { describe, expect, it } from 'vitest';
import {
  BLOCK_KINDS,
  PART_FIELDS,
  propertiesOf,
  TEXT_STYLES,
  type DocBlock,
  type DocInline,
} from '@/domain';
import { createLinkFor, createNet, linksNamedIn, publicNote, type PublicPlaces } from './links';
import { KEPT_BACK, PUBLIC_BLOCKS, PUBLIC_STYLES, publicText } from './text';

const ADDRESS = 'https://render.somebody.workers.dev';
const places: PublicPlaces = {
  address: ADDRESS,
  isPublic: (link) => ['cpt_shared', 'kafka'].includes(link),
};
const linkFor = createLinkFor(places);
const clean = (blocks: readonly DocBlock[]) =>
  publicText(blocks, {
    conceptId: 'cpt_page',
    linkFor,
    titleOf: (id) => ({ cpt_question: 'Why?', cpt_shared: 'And this?' })[id],
  });
const words = (text: string, styles = {}): DocInline => ({ type: 'text', text, styles });
const link = (href: string, text = 'words'): DocInline => ({
  type: 'link',
  href,
  content: [words(text) as never],
});
const block = (type: string, more: Partial<DocBlock> = {}): DocBlock => ({
  id: 'blk_0123456789ab',
  type,
  props: {},
  children: [],
  ...more,
});

describe('somebody has decided about', () => {
  it('every kind of block', () => {
    // A new kind is missing on public pages until it stands in PUBLIC_BLOCKS: what does it have that strangers must not see?
    expect(Object.keys(PUBLIC_BLOCKS).toSorted()).toEqual(Object.keys(BLOCK_KINDS).toSorted());
  });

  it.each(Object.entries(BLOCK_KINDS))('every property of %s', (type, kind) => {
    const sent = [...PUBLIC_BLOCKS[type]!, 'note'];
    const keptBack = Object.keys(kind.props).filter((name) => KEPT_BACK[`${type} ${name}`]);
    expect([...sent, ...keptBack].toSorted()).toEqual(Object.keys(propertiesOf(kind)).toSorted());
  });

  it('every style and everything that a text consists of', () => {
    expect([...PUBLIC_STYLES].toSorted()).toEqual(Object.keys(TEXT_STYLES).toSorted());
    // `publicText` names each of these itself.
    expect(PART_FIELDS).toEqual({
      block: ['id', 'type', 'props', 'content', 'children'],
      text: ['type', 'text', 'styles'],
      link: ['type', 'href', 'content'],
      table: ['type', 'columnWidths', 'headerRows', 'headerCols', 'rows'],
      row: ['cells'],
      cell: ['type', 'props', 'content'],
      cellProps: ['colspan', 'rowspan', 'textColor', 'backgroundColor', 'textAlignment'],
    });
  });
});

describe('what nobody has decided about is not sent', () => {
  const SECRET = 'secret';
  const unknown = { [SECRET]: SECRET, and: { [SECRET]: [SECRET] } };

  it.each(Object.keys(BLOCK_KINDS))('in %s', (type) => {
    const content = {
      inline: [{ ...words('own', { secret: SECRET, bold: SECRET }), ...unknown }],
      plain: [{ ...words('own'), ...unknown }],
      table: {
        type: 'tableContent' as const,
        ...unknown,
        rows: [
          {
            ...unknown,
            cells: [
              { type: 'tableCell', props: unknown as never, content: [words('own')], ...unknown },
              [{ type: 'mention', content: [words(SECRET)], ...unknown }],
            ],
          },
        ],
      },
      none: undefined,
    }[BLOCK_KINDS[type]!.content] as DocBlock['content'];
    // A value of another type is none that the app has written.
    const wrong = Object.fromEntries(
      Object.keys(propertiesOf(BLOCK_KINDS[type]!)).map((name) => [name, { [SECRET]: SECRET }]),
    );
    const sent = [
      ...clean([
        { ...block(type, { props: unknown as never, ...(content && { content }) }), ...unknown },
      ]).blocks,
      ...clean([block(type, { props: wrong as never, ...(content && { content }) })]).blocks,
    ];
    expect(JSON.stringify(sent)).not.toContain(SECRET);
  });

  it.each(['vault', 'constructor', '__proto__'])(
    'a block %s from a later version, with everything inside of it',
    (type) => {
      const later = block(type, { children: [block('paragraph', { content: [words(SECRET)] })] });
      expect(clean([later, block('divider')]).blocks).toEqual([
        { id: 'cpt_page:1', type: 'divider', props: {}, children: [] },
      ]);
    },
  );
});

it('what stands in columns goes through the same list, and a column without anything for strangers is none', () => {
  const column = (...children: DocBlock[]) => block('column', { props: { width: 2 }, children });
  const [secret, own] = ['secret', 'own'].map((text) => words(text));
  const hidden = block('vault', { content: [secret!] });
  const shown = block('paragraph', {
    props: { secret: 'secret' },
    content: [own!, link('/concepts/cpt_private', 'link')],
  });
  const both = clean([block('columnList', { children: [column(hidden, shown), column(shown)] })]);
  expect(JSON.stringify(both.blocks)).not.toMatch(/secret|cpt_private/);
  expect(
    both.blocks[0]!.children.map(({ type, props, children }) => [type, props, children.length]),
  ).toEqual([
    ['column', { width: 2 }, 1],
    ['column', { width: 2 }, 1],
  ]);
  const one = clean([block('columnList', { children: [column(hidden), column(shown)] })]);
  expect(one.blocks.map(({ type }) => type)).toEqual(['paragraph']);
});

it('everything else of a text arrives as it was written', () => {
  const styles = { bold: true, italic: true, underline: true, strike: true, textColor: 'red' };
  const blocks = [
    block('heading', {
      props: { level: 2, isToggleable: true, textAlignment: 'center', backgroundColor: 'blue' },
      content: [words('Tiếng Việt 🎯 <b>', styles), link('https://kafka.apache.org/x?a=1#b')],
      children: [block('checkListItem', { props: { checked: true }, content: [words('Done')] })],
    }),
    block('codeBlock', { props: { language: 'java' }, content: [words('if (a < b) {}\n')] }),
    block('mermaid', { props: { code: 'graph TD; A-->B', name: 'Flow' } }),
    block('callout', { props: { kind: 'tip' }, content: [words('Hint')] }),
    block('table', {
      content: {
        type: 'tableContent',
        columnWidths: [120, null],
        headerRows: 1,
        rows: [
          {
            cells: [
              { type: 'tableCell', props: { colspan: 2 }, content: [words('Wide')] },
              { type: 'tableCell', content: [] },
            ],
          },
        ],
      },
    }),
  ];
  let count = 0;
  const numbered = (all: readonly DocBlock[]): DocBlock[] =>
    all.map((one) => ({
      ...one,
      id: `cpt_page:${++count}`,
      children: numbered(one.children),
    }));
  expect(clean(blocks).blocks).toEqual(numbered(blocks));
});

describe('links', () => {
  it.each([
    ['/concepts/cpt_shared', '/cpt_shared'],
    ['/concepts/cpt_shared#blk_0123456789ab', '/cpt_shared'],
    ['https://haostudy.somebody.workers.dev/tech/concepts/cpt_shared', '/cpt_shared'],
    ['https://kafka.apache.org/concepts/brokers', 'https://kafka.apache.org/concepts/brokers'],
    ['mailto:somebody@example.org', 'mailto:somebody@example.org'],
    [`${ADDRESS}/kafka`, '/kafka'],
    [`${ADDRESS}/Kafka.html`, '/kafka'],
    [`${ADDRESS}/private-page`, null],
    ['/concepts/cpt_private', null],
    ['http://localhost:5180/tech/concepts/cpt_private?peek=concept:cpt_shared', null],
    ['https://haostudy.somebody.workers.dev/tech/concepts/cpt_private', null],
    ['https://haostudy.somebody.workers.dev/', null],
    ['https://haostudy.example.org/tech/folders/fol_0123456789ab', null],
    ['/folders/fol_0123456789ab', null],
    ['/settings/topics', null],
    ['http://192.168.1.20/router', null],
    ['http://nas/files', null],
    ['https://example.org/?u=%2fconcepts%2fcpt_0123456789ab', null],
    ['https://example.org/?u=%2Fconcepts%2Fcpt%5F0123456789ab', null],
    ['https://example.org/100%', 'https://example.org/100%'],
    ['javascript:alert(1)', null],
    ['data:text/html,hi', null],
    ['', null],
  ])('%s leads strangers to %s', (href, expected) => {
    expect(linkFor(href)).toBe(expected);
    const { blocks } = clean([block('paragraph', { content: [link(href)] })]);
    expect(blocks[0]!.content).toEqual([expected === null ? words('words') : link(expected)]);
  });

  it('in notes are the same', () => {
    const note =
      '- **Read** [this](/concepts/cpt_private) and [that](/concepts/cpt_shared)\n\nhttps://example.org/a';
    const expected = '- **Read** this and [that](/cpt_shared)\n\nhttps://example.org/a';
    expect(publicNote(note, linkFor)).toBe(expected);
    const { blocks } = clean([
      block('image', { props: { note }, children: [] }),
      block('paragraph', { content: [words('noted', { note })] }),
    ]);
    expect(blocks[0]!.props.note).toBe(expected);
    expect(blocks[1]!.content).toEqual([words('noted', { note: expected })]);
  });
});

it('a question has its words, and its page only when that is public', () => {
  const question = (id: string) => block('question', { props: { href: `/concepts/${id}` } });
  const { blocks } = clean(['cpt_question', 'cpt_shared', 'cpt_deleted'].map(question));
  expect(blocks.map(({ props }) => props)).toEqual([
    { text: 'Why?', href: '' },
    { text: 'And this?', href: '/cpt_shared' },
  ]);
});

it('a page names what it shows, and nothing else can be asked for', () => {
  const { blocks, drawingIds, fileIds } = clean([
    block('image', { props: { url: 'attachment:att_shown', name: 'passport.png', caption: 'A' } }),
    block('file', { props: { url: 'attachment:att_file', name: 'notes.pdf' } }),
    block('image', { props: { url: 'https://example.org/a.png' } }),
    block('image', { props: { url: 'http://localhost/a.png' } }),
    block('image', { props: { url: 'data:image/png;base64,AAAA' } }),
    block('video', { props: { url: 'data:text/html,hi' } }),
    block('drawing', { props: { drawingId: 'drw_shown', width: 300 } }),
    block('vault', { props: { url: 'attachment:att_hidden', drawingId: 'drw_hidden' } }),
  ]);
  expect(blocks.map(({ props }) => props)).toEqual([
    { url: '/cpt_page/att_shown', caption: 'A' },
    { url: '/cpt_page/att_file', name: 'notes.pdf' },
    { url: 'https://example.org/a.png' },
    { url: '' },
    { url: 'data:image/png;base64,AAAA' },
    { url: '' },
    { drawingId: 'drw_shown', width: 300 },
  ]);
  expect([...drawingIds]).toEqual(['drw_shown']);
  expect([...fileIds]).toEqual(['att_shown', 'att_file']);
});

describe('words in which somebody has pasted an address', () => {
  const net = createNet(places, new Set(['drw_0123456789ab']));
  const APP = 'https://haostudy.somebody.workers.dev';

  it.each([
    ['see http://localhost:5180/tech/concepts/cpt_private#x, please', 'see …, please'],
    ['Look here:\nhttp://localhost:5180/tech/concepts/cpt_private', 'Look here:\n…'],
    ['ids\ncpt_0123456789ab\ttop_0123456789ab', 'ids\n…\t…'],
    ['(/concepts/cpt_private)', '(…)'],
    ['cpt_0123456789ab and cpt_shared', '… and cpt_shared'],
    ['"fol_0123456789ab"\nnext', '"…"\nnext'],
    ['?u=%2fconcepts%2Fcpt_0123456789ab', '…'],
    [`${ADDRESS}/my-salary and ${ADDRESS}/kafka`, `… and ${ADDRESS}/kafka`],
    [`${ADDRESS}/kafka?from=cpt_private`, '…'],
    [`It is at ${APP}/tech/settings now`, 'It is at … now'],
    ['haostudy.somebody.workers.dev', '…'],
    [`${APP}/tech/concepts/cpt_shared`, `${ADDRESS}/cpt_shared`],
    ['http://localhost:8080/actuator stays', 'http://localhost:8080/actuator stays'],
    ['drw_0123456789ab stays', 'drw_0123456789ab stays'],
    [
      'top_k, top_10, att_mask, fol_, res_net and desktop_applications stay',
      'top_k, top_10, att_mask, fol_, res_net and desktop_applications stay',
    ],
    ['Tiếng Việt 🎯 \\ "quoted" stays', 'Tiếng Việt 🎯 \\ "quoted" stays'],
  ])('%s', (text, expected) => {
    expect(net.clean(text)).toBe(expected);
    // Wherever it stands, and what is sent can be read again.
    const among = (part: string) => ({
      a: [{ part }, part],
      '"\\': `\\"${part}"\\`,
      b: 1,
      c: null,
    });
    expect(JSON.parse(net.toJson(among(text)))).toEqual(
      JSON.parse(JSON.stringify(among(text)), (_, value: unknown) =>
        typeof value === 'string' ? net.clean(value) : value,
      ),
    );
    expect(JSON.parse(net.toJson({ text }))).toEqual({ text: expected });
  });

  it('are looked at quickly, also when there is a picture among them', () => {
    const picture = `data:image/png;base64,${'AbC4_'.repeat(400_000)}`;
    const start = performance.now();
    expect(net.toJson([`${picture} cpt_private`])).toBe(JSON.stringify([`${picture} …`]));
    expect(performance.now() - start).toBeLessThan(1_000);
  });
});

it('asks about everything at once that could be public', () => {
  const stored = `{"href":"/concepts/cpt_a#x"} [x](/concepts/cpt_b) ${ADDRESS}/Kafka.html ${ADDRESS}/kafka cpt_a`;
  expect(linksNamedIn(stored, ADDRESS)).toEqual(['cpt_a', 'cpt_b', 'kafka']);
});

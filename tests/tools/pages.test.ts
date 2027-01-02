import { describe, expect, it } from 'vitest';
import { BLOCK_KINDS, markdownToBlocks, type DocBlock, type RichDocument } from '@/domain';
import { createNames } from '../../tools/backup/pages/file-names.ts';
import { writePages } from '../../tools/backup/pages/write-pages.ts';
import { awkwardContent } from './awkward-content.ts';

const files = new Map([
  ['att_image', 'files/att_image.png'],
  ['att_preview', 'files/att_preview.svg'],
  ['att_notes', 'files/att_notes (1).txt'],
]);

function pagesOf(blocks: DocBlock[]) {
  const content = awkwardContent();
  const documents: RichDocument[] = content.documents.map((document) =>
    document.id === 'doc_everything' ? { ...document, blocks } : document,
  );
  return new Map(
    writePages({ ...content, documents }, files, 'About').map(({ path, text }) => [path, text]),
  );
}
const everything = () =>
  new Map(writePages(awkwardContent(), files, 'About').map(({ path, text }) => [path, text]));

const paragraph = (content: DocBlock['content']): DocBlock => ({
  id: 'b',
  type: 'paragraph',
  props: {},
  ...(content && { content }),
  children: [],
});
const text = (value: string, styles = {}) => ({ type: 'text' as const, text: value, styles });
const link = (href: string) => ({ type: 'link' as const, href, content: [text('here')] });

describe('names of files', () => {
  it('are accepted by every system', () => {
    const nameOf = createNames();
    expect(
      ['../../etc/passwd', 'CON', 'con.txt', 'a:b?', ' .hidden. ', '', 'x\u202Etxt.exe'].map(
        nameOf,
      ),
    ).toEqual(['etc passwd', 'CON_', 'con_.txt', 'a b', 'hidden', 'Untitled', 'x txt.exe']);
    expect(Buffer.byteLength(nameOf('👩‍👩‍👧‍👦'.repeat(80)))).toBeLessThanOrEqual(200);
  });

  it('are different even where capital letters do not count', () => {
    const nameOf = createNames();
    expect(['Heap', 'heap', 'HEAP', 'heap (2)'].map(nameOf)).toEqual([
      'Heap',
      'heap (2)',
      'HEAP (3)',
      'heap (2) (2)',
    ]);
  });
});

/** What nobody misses who reads without the app. `data.json` has it. */
const NOT_SHOWN = {
  topics: ['color', 'createdAt', 'order', 'updatedAt'],
  concepts: ['datesSetAt', 'practiceCount'],
};

function somethingElse(value: unknown): unknown {
  if (Array.isArray(value)) return [];
  return typeof value === 'number' ? 4 - value : `Something else than ${String(value)}`;
}

describe('pages for reading without the app', () => {
  it.each(['topics', 'concepts'] as const)('show every property of %s', (name) => {
    const isShown = (property: string) => {
      const content = awkwardContent();
      const records = content.collections[name].map((record) => ({
        ...record,
        [property]: somethingElse(record[property as keyof typeof record]),
      }));
      const collections = { ...content.collections, [name]: records };
      const pages = writePages({ ...content, collections }, files, 'About');
      return pages.some(({ path, text: page }) => everything().get(path) !== page);
    };
    const properties = Object.keys(awkwardContent().collections[name][0]!);
    expect(properties.filter((property) => !isShown(property)).toSorted()).toEqual(NOT_SHOWN[name]);
  });

  it('has one for everything with a text, and a first one that leads there', () => {
    const paths = [...everything().keys()];
    expect(paths).toContain('concepts/Everything.html');
    expect(paths).toContain('concepts/CON .. “Titel” i 日本語.md');
    expect(paths).toContain('concepts/Why b Because b.html');
    expect(paths).toContain('documents/Belongs to nothing.md');
    expect(everything().get('index.html')).toContain('href="concepts/Everything.html"');
  });

  it('keeps names with line breaks in the heading or the point of a list that they belong to', () => {
    const content = awkwardContent();
    const topics = content.collections.topics.map((topic) => ({
      ...topic,
      name: 'System\nDesign',
    }));
    const collections = { ...content.collections, topics };
    const pages = writePages({ ...content, collections }, files, 'About');
    const textOf = (wanted: string) => pages.find(({ path }) => path === wanted)?.text;
    expect(textOf('index.md')).toContain('## System Design');
    expect(textOf('concepts/Everything.md')).toMatch(/^- .*System Design/m);
  });

  it('says how concepts are connected, as far as the connection has a name', () => {
    expect(everything().get('concepts/Everything.html')).toContain('> because : CON/../');
    expect(everything().get('concepts/CON .. “Titel” i 日本語.html')).toContain(
      '>Everything. A note',
    );
  });

  it('never runs anything and never opens an address that could', () => {
    for (const [path, html] of everything()) {
      if (!path.endsWith('.html')) continue;
      expect(html).not.toMatch(/<script|href="javascript|<b>"/i);
    }
  });

  it('leads to other pages and to the files next to it', () => {
    const blocks = [
      paragraph([
        link('/concepts/cpt_2'),
        link('http://localhost:5191/concepts/cpt_question?mode=x#y'),
        link('https://study.example/tech/concepts/cpt_question#y'),
        link('/technology/concepts/cpt_question'),
        link('attachment:att_notes'),
        link('/concepts/gone'),
        link('https://example.com/a?b=(c)'),
      ]),
    ];
    const pages = pagesOf(blocks);
    const html = pages.get('concepts/Everything.html')!;
    expect(html).toContain('href="Why%20b%20Because%20b.html"');
    expect(html).toContain('href="../files/att_notes%20%281%29.txt"');
    expect(html).toContain('<span class="no-link" title="/concepts/gone">here</span>');
    expect(html).toContain('href="https://example.com/a?b=(c)"');
    expect(pages.get('concepts/Everything.md')).toContain('](../files/att_notes%20%281%29.txt)');
  });

  it('shows drawings as pictures, and their text when they have none', () => {
    const pages = everything();
    expect(pages.get('concepts/Everything.html')).toContain('src="../files/att_preview.svg"');
    expect(pages.get('concepts/Everything.md')).toContain(
      '![How it works](../files/att_preview.svg)',
    );
    expect(pages.get('concepts/Everything.md')).toContain('Drawing (without a picture): Client');
  });

  it.each(Object.keys(BLOCK_KINDS))('knows blocks of the kind %s', (type) => {
    const pages = pagesOf([{ id: 'b', type, props: {}, children: [] }]);
    for (const format of ['html', 'md']) {
      expect(pages.get(`concepts/Everything.${format}`)).not.toContain('is not known');
    }
  });

  it('shows everything that is folded in the app or stands in a box', () => {
    const html = everything().get('concepts/Everything.html')!;
    expect(html).toContain('<aside class="callout is-warning"><p class="kind">warning</p>');
    expect(html).not.toMatch(/<details(?! open)/);
    const markdown = everything().get('concepts/Everything.md')!;
    expect(markdown).toContain('<summary><h2>Closed section</h2></summary>\n\nInside of a section');
    expect(markdown).toContain('> [!WARNING]\n> A &lt;hint>\n>\n> More in the box');
    for (const page of [html, markdown]) {
      for (const words of ['Hidden', 'A point in the box', 'A box in the box']) {
        expect(page).toContain(words);
      }
    }
  });

  it('shows columns beside each other, and in Markdown as the app reads them', () => {
    const html = everything().get('concepts/Everything.html')!;
    expect(html).toMatch(
      /<div class="columns"><div style="flex-grow:1.5"><h\d.*>Left &lt;column&gt;<\/h\d>[^]*att_image.png[^]*<div style="flex-grow:0.5"><p>On the right<\/p><\/div><\/div>/,
    );
    const markdown = everything().get('concepts/Everything.md')!;
    const columns = markdownToBlocks(markdown.slice(markdown.indexOf('<columns>'))).at(0)!;
    expect(columns.children.map(({ type, props }) => [type, props.width])).toEqual([
      ['column', 1.5],
      ['column', 0.5],
    ]);
  });

  it('has the headers of a table where the app has them, also beside a cell from above', () => {
    const tall = { type: 'tableCell' as const, content: [text('tall')], props: { rowspan: 2 } };
    const rows = [{ cells: [tall, [text('fast')]] }, { cells: [[text('slow')]] }];
    const table = { ...paragraph({ type: 'tableContent', headerCols: 1, rows }), type: 'table' };
    const html = pagesOf([table]).get('concepts/Everything.html')!;
    expect(html.match(/<(t[dh])[ >]/g)).toEqual(['<th ', '<td>', '<td>']);
  });

  it('shows the text of blocks that nobody knows yet', () => {
    const [, html] = [...everything()].find(
      ([path]) => path.includes('Titel') && path.endsWith('html'),
    )!;
    for (const part of [
      'hologram',
      'Text in an unknown block',
      'unknown inline',
      'Below an unknown block',
    ]) {
      expect(html).toContain(part);
    }
  });

  it('keeps types in angle brackets visible in Markdown', () => {
    const pages = pagesOf([
      paragraph([text('List<String> & co, '), text('Set<T>', { code: true })]),
    ]);
    expect(pages.get('concepts/Everything.md')).toContain('List&lt;String> & co, `Set<T>`');
  });

  it('is complete even if a document has a structure that nobody expects', () => {
    const pages = pagesOf([{ ...paragraph([]), content: 'only a text' as never }]);
    expect(pages.get('concepts/Everything.html')).toContain('It is complete in data.json');
    expect(pages.get('concepts/Everything.md')).toContain('It is complete in data.json');
  });
});

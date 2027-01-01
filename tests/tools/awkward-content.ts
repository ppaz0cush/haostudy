import type { WorkspaceSnapshot } from '@/contract';
import {
  attachmentUrl,
  documentToPlainText,
  EMPTY_TABLE_FILTER,
  QUESTION_TYPE_ID,
  TYPE_FIELD_ID,
  type Attachment,
  type DocBlock,
  type DocInline,
  type DocText,
  type Drawing,
  type RichDocument,
} from '@/domain';

const AT = '2026-12-25T10:00:00.123Z';
const dates = { createdAt: AT, updatedAt: AT };
const editable = { ...dates, datesSetAt: null };

/** Whatever could be changed by a program that means well. */
export const AWKWARD_TEXT = [
  '  leading, trailing and   inner spaces  ',
  'Speling misstakes stay teh same',
  'Tab\tand line\nbreak and Windows\r\nline break',
  'Tiếng Việt, 日本語, العربية, e\u0301 is not é, 👩‍👩‍👧‍👦 🇻🇳',
  '\u00a0no-break\u200bzero-width\u202Eright-to-left\u202C\ufeff',
  'NUL \u0000 and escape \u001b[31m',
  '\'; DROP TABLE documents; -- "quoted" \\ backslash \\n %s ${x} $& $1',
  '<script>alert("x")</script> &amp; &lt;b&gt; <!-- x --> ]]>',
  '**not bold** _not italic_ `not code` [no](link) # no heading | no cell',
  '1e400 -0 0.1+0.2=0.30000000000000004 9007199254740993',
];

let blocks = 0;
const block = (
  type: string,
  content?: DocBlock['content'],
  props: DocBlock['props'] = {},
  children: DocBlock[] = [],
): DocBlock => ({ id: `b${++blocks}`, type, props, ...(content ? { content } : {}), children });
const text = (value: string, styles: DocText['styles'] = {}): DocInline => ({
  type: 'text',
  text: value,
  styles,
});

const CODE = 'const fence = "```";\n\n\tif (a < b && c > d) {\n  // 🙂 trailing spaces   \n}\n';

const everyBlock: DocBlock[] = [
  ...[1, 2, 3].map((level) => block('heading', [text(`Heading ${level}`)], { level })),
  block('heading', [text('Closed section')], { level: 2, isToggleable: true }, [
    block('paragraph', [text('Inside of a section')]),
  ]),
  ...AWKWARD_TEXT.map((value) => block('paragraph', [text(value)])),
  block('paragraph', []),
  block('paragraph', [
    text('bold', { bold: true }),
    text(' and '),
    text('all', { bold: true, italic: true, underline: true, strike: true }),
    text('colored', { textColor: 'red', backgroundColor: 'yellow' }),
    text('co`de', { code: true }),
    {
      type: 'link',
      href: 'https://example.com/?a=1&b="2"',
      content: [{ type: 'text', text: 'a link', styles: { italic: true } }],
    },
    {
      type: 'link',
      href: '/concepts/cpt_1',
      content: [{ type: 'text', text: 'another concept', styles: {} }],
    },
    {
      type: 'link',
      href: 'javascript:alert(1)',
      content: [{ type: 'text', text: 'never run this', styles: {} }],
    },
    {
      type: 'link',
      href: attachmentUrl('att_notes'),
      content: [{ type: 'text', text: 'a file', styles: {} }],
    },
  ]),
  block('bulletListItem', [text('One')], {}, [
    block('bulletListItem', [text('Two')], {}, [block('numberedListItem', [text('Three')])]),
    block('codeBlock', [text('nested()')], { language: 'javascript' }),
  ]),
  block('numberedListItem', [text('Starts at seven')], { start: 7 }),
  block('numberedListItem', [text('Eight')]),
  block('checkListItem', [text('Done')], { checked: true }),
  block('checkListItem', [text('Open')], { checked: false }),
  block('toggleListItem', [text('Toggle')], {}, [block('paragraph', [text('Hidden')])]),
  block('quote', [text('Two\nlines')], { backgroundColor: 'blue' }),
  block('callout', [text('A <hint>')], { kind: 'warning' }, [
    block('paragraph', [text('More in the box')]),
    block('bulletListItem', [text('A point in the box')]),
    block('toggleListItem', [text('Folded in the box')], {}, [
      block('callout', [text('A box in the box')], { kind: 'tip' }),
    ]),
  ]),
  block('divider'),
  block('codeBlock', [text(CODE)], { language: 'typescript' }),
  block('codeBlock', [text('')], { language: 'text' }),
  block('table', {
    type: 'tableContent',
    columnWidths: [120, null, 80],
    headerRows: 1,
    headerCols: 1,
    rows: [
      { cells: [[text('A | B')], [text('Two\nlines')], []] },
      {
        cells: [
          {
            type: 'tableCell',
            content: [text('merged', { bold: true })],
            props: { colspan: 2, rowspan: 1, textAlignment: 'right', backgroundColor: 'green' },
          },
          [text(' x ')],
        ],
      },
    ],
  }),
  block('image', undefined, {
    url: attachmentUrl('att_image'),
    name: 'image.png',
    caption: 'An [image] "quoted"',
    showPreview: true,
    previewWidth: 320,
  }),
  block('image', undefined, { url: 'https://example.com/x.png', caption: 'From the internet' }),
  block('image', undefined, { url: '' }),
  block('file', undefined, { url: attachmentUrl('att_notes'), name: 'Notes – “final”.txt' }),
  block('audio', undefined, { url: attachmentUrl('att_empty'), name: 'silence.mp3' }),
  block('drawing', undefined, { drawingId: 'drw_1', caption: 'How it works' }),
  block('drawing', undefined, { drawingId: 'drw_unfinished', caption: '' }),
  block('drawing', undefined, { drawingId: 'drw_map', caption: 'Mindmap 🌿' }),
  block('question', undefined, { href: '/concepts/cpt_question' }),
  block('mermaid', undefined, {
    code: 'flowchart TD\n    A[“Đồng bộ” <b>] --> B\n\n```\n~~~',
    name: 'Key `rotation` & <i>',
  }),
  block('columnList', undefined, {}, [
    block('column', undefined, { width: 1.5 }, [
      block('heading', [text('Left <column>')], { level: 2 }),
      block('image', undefined, { url: attachmentUrl('att_image'), name: 'image.png' }),
    ]),
    block('column', undefined, { width: 0.5 }, [block('paragraph', [text('On the right')])]),
  ]),
];

const fromTheFuture: DocBlock[] = [
  block('paragraph', [text('Known')]),
  block(
    'hologram',
    [
      text('Text in an unknown block'),
      {
        type: 'mention',
        user: 'x',
        content: [{ type: 'text', text: 'unknown inline', styles: {} }],
      } as unknown as DocInline,
    ],
    { depth: 3.5 },
    [block('paragraph', [text('Below an unknown block', { sparkle: true } as DocText['styles'])])],
  ),
];

const document = (id: string, content: DocBlock[]): RichDocument => ({
  id,
  format: 'blocks',
  formatVersion: 1,
  blocks: content,
  plainText: documentToPlainText(content),
  ...dates,
});

/** The smallest PNG, so that a browser really shows something. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="80"><rect width="200" height="80" fill="#fff"/><text x="20" y="45">Drawing 🙂</text></svg>';

const file = (id: string, name: string, mimeType: string, content: BlobPart): Attachment => {
  const blob = new Blob([content], { type: mimeType });
  return { id, name, mimeType, size: blob.size, blob, createdAt: AT };
};

const drawing = (id: string, preview: Drawing['preview']): Drawing => ({
  id,
  content: {
    format: 'excalidraw',
    formatVersion: 2,
    scene: {
      elements: [{ id: 'e1', x: 0.1 + 0.2, y: -1e-7, width: 1e21, text: AWKWARD_TEXT.join('\n') }],
      nothing: null,
    },
    files: { engineFile: 'att_image' },
    plainText: 'Client\nServer',
  },
  preview,
  conflicts: [
    { format: 'excalidraw', formatVersion: 2, scene: [], files: {}, plainText: 'The other one' },
  ],
  ...dates,
});

/** Everything that formats, code, tables, drawings, files, Unicode and whitespace can do. */
export function awkwardContent(): WorkspaceSnapshot {
  const concept = (id: string, title: string, documentId: string | null) => ({
    id,
    title,
    otherNames: [],
    typeId: null,
    topicIds: ['top_2', 'top_1'],
    status: 'learning' as const,
    priority: 'high' as const,
    documentId,
    missed: AWKWARD_TEXT[0]!,
    lastResult: null,
    practicedAt: null,
    practiceCount: 0,
    values: {},
    ...editable,
  });
  const field = (id: string, holds: 'choices' | 'text' | 'number' | 'date', order: number) => ({
    id,
    name: `My <${holds}>`,
    holds,
    isMultiple: holds === 'choices',
    order,
    ...dates,
  });
  return {
    collections: {
      topics: ['top_1', 'top_2'].map((id, index) => ({
        id,
        name: index === 0 ? 'Same name' : '../../Same name: <b>"*?|',
        color: 'teal' as const,
        parentId: index === 0 ? 'top_2' : null,
        order: index + 0.5,
        ...dates,
      })),
      fields: [
        { ...field(TYPE_FIELD_ID, 'choices', 0), name: 'Type', isMultiple: false },
        field('fld_choices', 'choices', 1),
        field('fld_text', 'text', 2),
        field('fld_number', 'number', 3),
        field('fld_date', 'date', 4),
      ],
      choices: [
        ...[QUESTION_TYPE_ID, 'cho_template'].map((id, order) => ({
          id,
          fieldId: TYPE_FIELD_ID,
          name: id.slice('cho_'.length),
          color: 'amber' as const,
          order,
          ...dates,
        })),
        ...['cho_a', 'cho_b'].map((id, order) => ({
          id,
          fieldId: 'fld_choices',
          name: `Choice “${id}” & <b>`,
          color: 'red' as const,
          order: order + 0.1,
          ...dates,
        })),
      ],
      concepts: [
        {
          ...concept('cpt_1', 'Everything', 'doc_everything'),
          otherNames: ['Tất cả 🙂', '<b>"all"</b>, [\'x\']'],
          values: {
            fld_choices: ['cho_b', 'cho_a'],
            fld_text: AWKWARD_TEXT[3]!,
            fld_number: 0.1 + 0.2,
            fld_date: '2026-12-25',
          },
        },
        concept('cpt_2', ' CON/../ “Titel” <i>\u0000 日本語 ', 'doc_future'),
        { ...concept('cpt_3', '', null), topicIds: [] },
        {
          ...concept('cpt_question', 'Why?\n<b>Because</b>', 'doc_answer'),
          typeId: QUESTION_TYPE_ID,
          lastResult: 'partly',
          practicedAt: AT,
          practiceCount: 1,
        },
      ],
      practiceResults: [
        {
          id: 'res_1',
          conceptId: 'cpt_question',
          practicedAt: AT,
          rating: 'partly',
          previousRating: null,
          ...dates,
        },
      ],
      relationshipTypes: [
        {
          id: 'rlt_related',
          name: 'Related',
          inverseName: '',
          directed: false,
          color: 'gray',
          line: 'dashed',
          order: 0,
          ...dates,
        },
      ],
      relationships: [
        {
          id: 'rel_1',
          sourceId: 'cpt_1',
          targetId: 'cpt_2',
          typeId: 'rlt_related',
          directed: true,
          label: ' because ',
          note: 'A note\n- with **points**',
          ...dates,
        },
      ],
      folders: [
        { id: 'fol_1', name: 'In <b>?', parentId: 'fol_2', order: 0.5, ...dates },
        { id: 'fol_2', name: '', parentId: null, order: 1, ...dates },
      ],
      tableViews: [
        {
          id: 'tbv_1',
          folderId: 'fol_1',
          name: ' My view ',
          filter: { ...EMPTY_TABLE_FILTER, text: 'a "b" %', results: ['no', 'never'] },
          columns: ['title', 'field:fld_number'],
          layout: { sorting: [{ id: 'title', desc: true }], columnWidths: { title: 320.5 } },
          defaults: {},
          practiceOrder: 'weak',
          order: 0.25,
          ...dates,
        },
      ],
    },
    documents: [
      document('doc_everything', everyBlock),
      document('doc_future', fromTheFuture),
      document('doc_answer', [block('paragraph', [text('Because.')])]),
      document('doc_nobody', [block('paragraph', [text('Belongs to nothing')])]),
    ],
    drawings: [
      drawing('drw_1', { attachmentId: 'att_preview', width: 200, height: 80, contentKey: 'k' }),
      drawing('drw_unfinished', null),
      drawing('drw_alone', null),
      {
        ...drawing('drw_map', null),
        content: {
          format: 'mindmap',
          formatVersion: 1,
          scene: {
            branches: [
              { id: 'center', text: 'Mind & "map" <b>\n🌿' },
              { id: 'a', parent: 'center', text: '', link: '/concepts/cpt_1', isNamed: true },
              { id: 'b', parent: 'a', text: 'Ẩn', at: { x: 1.5, y: -2, side: 'left' } },
            ],
            lines: [{ id: 'l', from: 'a', to: 'b', text: '→' }],
            isFree: true,
          },
          files: {},
          plainText: 'Mind & "map" <b>\n🌿\nẨn\n→',
        },
      },
    ],
    attachments: [
      file('att_image', '../image "1".png', 'image/png', PNG),
      file('att_preview', 'drawing.svg', 'image/svg+xml', SVG),
      file('att_notes', 'Notes – “final”.txt', 'text/plain', 'Line one\r\nZeile zwei ü\n'),
      file('att_empty', 'silence.mp3', 'audio/mpeg', ''),
      // The same content under another name is stored once.
      file('att_copy', 'copy', 'application/octet-stream', PNG),
    ],
  };
}

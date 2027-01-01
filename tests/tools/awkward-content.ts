import type { WorkspaceSnapshot } from '@/contract';
import {
  attachmentUrl,
  documentToPlainText,
  EMPTY_QUESTION_FILTER,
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
  block('diagram', undefined, { name: 'Kiến trúc <all> & "more"' }, [
    block('drawing', undefined, { drawingId: 'drw_layer', caption: 'Overview' }),
    block('drawing', undefined, { drawingId: 'drw_layer_2', caption: 'Details 🔍' }),
    block('boxNote', [text('Máy chủ <1>')], { key: 'k1' }, [
      block('paragraph', [text('What the box is about')]),
      block('image', undefined, { url: attachmentUrl('att_image'), caption: 'In a note' }),
    ]),
    block('boxNote', [], { key: 'k2' }),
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
    description: AWKWARD_TEXT[0]!,
    topicIds: ['top_2', 'top_1'],
    subpageIds: ['sub_2', 'sub_1'],
    status: 'learning' as const,
    priority: 'high' as const,
    documentId,
    archivedAt: null,
    typeId: null,
    missed: '',
    lastResult: null,
    practicedAt: null,
    practiceCount: 0,
    values: {},
    ...editable,
  });
  return {
    collections: {
      topics: ['top_1', 'top_2'].map((id, index) => ({
        id,
        name: index === 0 ? 'Same name' : '../../Same name: <b>"*?|',
        description: '',
        color: 'teal' as const,
        parentId: null,
        fundamentalConceptIds: index === 0 ? ['cpt_2', 'cpt_1'] : [],
        order: index + 0.5,
        ...dates,
      })),
      subpages: [
        {
          id: 'sub_1',
          scope: 'concepts',
          parentId: 'sub_2',
          name: 'In <b>?',
          order: 0.5,
          ...dates,
        },
        { id: 'sub_2', scope: 'concepts', parentId: null, name: '', order: 1, ...dates },
        {
          id: 'sub_q',
          scope: 'questions',
          parentId: null,
          name: 'Company <A>',
          order: 0,
          ...dates,
        },
        { id: 'sub_b', scope: 'boards', parentId: null, name: 'Big', order: 0, ...dates },
      ],
      concepts: [
        concept('cpt_1', 'Everything', 'doc_everything'),
        concept('cpt_2', ' CON/../ “Titel” <i>\u0000 日本語 ', 'doc_future'),
        { ...concept('cpt_3', '', null), topicIds: [], subpageIds: [], archivedAt: AT },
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
          note: '',
          ...dates,
        },
      ],
      boards: [
        {
          id: 'brd_1',
          name: 'Board',
          description: '',
          subpageIds: ['sub_b'],
          topicIds: ['top_2', 'top_1'],
          priority: 'high',
          hiddenRelationshipIds: ['rel_1'],
          drawingIds: [],
          isMindmap: false,
          ...editable,
        },
        {
          id: 'brd_2',
          name: 'Drawn board',
          description: '',
          subpageIds: [],
          topicIds: [],
          hiddenRelationshipIds: [],
          priority: 'low',
          drawingIds: ['drw_board'],
          isMindmap: false,
          ...editable,
        },
        {
          id: 'brd_map',
          name: 'Mindmap 🌿',
          description: '',
          subpageIds: [],
          topicIds: [],
          hiddenRelationshipIds: [],
          priority: 'low',
          drawingIds: ['drw_map'],
          isMindmap: true,
          ...editable,
        },
      ],
      boardFrames: [
        {
          id: 'frm_1',
          boardId: 'brd_1',
          title: AWKWARD_TEXT[5]!,
          color: 'teal',
          x: 1000.1,
          y: -50.5,
          width: 480,
          height: 1000 / 3,
          ...dates,
        },
      ],
      boardNodes: [
        {
          id: 'nod_1',
          boardId: 'brd_1',
          conceptId: 'cpt_1',
          // More digits than some programs keep.
          x: 1055.0833333333335,
          y: -0.1 - 0.2,
          width: 1 / 3,
          height: 1e-9,
          shape: 'hexagon',
          color: null,
          frameId: 'frm_1',
          ...dates,
        },
      ],
      questions: [
        {
          id: 'qst_1',
          title: 'Why?\n<b>Because</b>',
          note: AWKWARD_TEXT[5]!,
          answerDocumentId: 'doc_answer',
          subpageIds: ['sub_q'],
          topicIds: ['top_1'],
          conceptIds: ['cpt_2', 'cpt_1'],
          status: 'new',
          priority: 'low',
          difficulty: 'hard',
          confidence: 3,
          lastReviewedAt: AT,
          reviewCount: 1,
          archivedAt: null,
          ...editable,
        },
      ],
      questionReviews: [
        {
          id: 'rev_1',
          questionId: 'qst_1',
          reviewedAt: AT,
          confidence: 3,
          previousConfidence: null,
        },
      ],
      attempts: [
        {
          id: 'atm_1',
          questionId: 'qst_1',
          documentId: 'doc_attempt',
          reviewId: 'rev_1',
          plannedMinutes: 45,
          seconds: 2460,
          ...dates,
        },
        {
          id: 'atm_2',
          questionId: 'qst_1',
          documentId: null,
          reviewId: null,
          plannedMinutes: null,
          seconds: 0,
          ...dates,
        },
      ],
      savedViews: [
        {
          id: 'viw_1',
          scope: 'questions',
          name: ' My view ',
          filter: { ...EMPTY_QUESTION_FILTER, text: 'a "b" %', confidences: [3, 0] },
          layout: {
            display: 'table',
            sorting: [{ id: 'title', desc: true }],
            hiddenColumns: ['note'],
            columnOrder: ['title', 'note'],
            columnWidths: { title: 320.5 },
            groupBy: 'topics',
          },
          subpageIds: ['sub_q'],
          order: 0.25,
          ...dates,
        },
      ],
      templates: [
        {
          id: 'tpl_1',
          name: 'Story: <b>?',
          documentId: 'doc_template',
          topicIds: ['top_2', 'top_1'],
          order: 1,
          ...dates,
        },
        { id: 'tpl_empty', name: '', documentId: null, topicIds: [], order: 0, ...dates },
      ],
      fields: [],
      choices: [],
      folders: [],
      tableViews: [],
      practiceResults: [],
    },
    documents: [
      document('doc_everything', everyBlock),
      document('doc_future', fromTheFuture),
      document('doc_answer', [block('paragraph', [text('Because.')])]),
      document('doc_attempt', [block('paragraph', [text('Maybe because.')])]),
      document('doc_template', [block('heading', [text('Situation')], { level: 2 })]),
      document('doc_nobody', [block('paragraph', [text('Belongs to nothing')])]),
    ],
    drawings: [
      drawing('drw_1', { attachmentId: 'att_preview', width: 200, height: 80, contentKey: 'k' }),
      drawing('drw_unfinished', null),
      drawing('drw_layer', {
        attachmentId: 'att_preview',
        width: 200,
        height: 80,
        contentKey: 'k',
      }),
      drawing('drw_layer_2', null),
      drawing('drw_alone', null),
      drawing('drw_board', null),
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

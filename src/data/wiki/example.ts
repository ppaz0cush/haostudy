import {
  DIAGRAM_BLOCK,
  documentIdFor,
  documentToPlainText,
  EMPTY_DRAWING,
  markdownToBlocks,
  nowIso,
  type Article,
  type BoxNote,
  type Diagram,
  type DiagramLayer,
  type DocBlock,
  type Drawing,
  type Id,
  type JsonValue,
  type Template,
  type Topic,
} from '@/domain';
import type { StoredRecord, StoredWikiRecord } from './browser-store';

const CHAT = 'art_example_chat';
const FAN_OUT = 'art_example_fanout';
const QUEUE = 'art_example_queue';
const DIAGRAM = 'dgm_example';
const NOTE = 'not_example_server';

const HEADINGS = [
  'Functional requirements',
  'Non-functional requirements',
  'Core entities',
  'API',
  'High-level design',
  'Deep dives',
  'Trade-offs',
  'What I would say in two minutes',
];

/** Stands where the diagram comes in the text below. */
const DIAGRAM_HERE = 'DIAGRAM';

const CHAT_TEXT = `
This is an example to try things out. Change it as you like.

## Functional requirements

1. Two people, or a small group, send messages to each other.
2. Whoever was offline gets everything that he has missed.
3. A message is shown as sent, delivered and read.

## Non-functional requirements

- **Fast:** a message arrives in less than 500 ms when both are online.
- **Nothing is lost,** even when a server stops.
- The order within one chat is the same for everybody.

## Core entities

| Entity | What it is |
| --- | --- |
| User | Somebody with one or several devices |
| Chat | Its members, and the number of the latest message |
| Message | Chat, number, sender, text, time |

## API

### Sending

~~~json
{ "type": "send", "chatId": "c1", "clientId": "a7", "text": "Hello" }
~~~

The clientId makes it safe to send the same message again.

### Catching up

After connecting, the app says which number it has seen last, and gets everything since.

## High-level design

${DIAGRAM_HERE}

A message is stored **before** anybody is told about it. So a server that stops only costs time.

## Deep dives

### How does a message find the right server?

Every device is connected to one of many chat servers. More about that in [Fan-out](/articles/${FAN_OUT}).

### What happens to those who are offline?

Their messages wait in the inbox until the device confirms them.

## Trade-offs

- WebSocket instead of asking again and again: faster, but every server has to remember its connections.

## What I would say in two minutes

Store first, then deliver. Each chat counts its messages, so catching up is one question.
`;

const FAN_OUT_TEXT = `
## The problem

The sender and the receiver are connected to different servers.

## Options

- **One channel for each user:** simple, and only the server with that user listens.
- **One channel for each chat:** less work for large groups, more listening.

See also [Queue or log?](/articles/${QUEUE}), and the example in [Design a chat app](/articles/${CHAT}).
`;

const QUEUE_TEXT = `
## Queue

A message is gone once somebody has dealt with it.

## Log

Messages stay for a while, and each reader remembers how far it has come.
`;

const NOTE_TEXT = `
Holds the connections of its devices, and nothing else that would be missed.

- Stores a message first, then passes it on.
- When it stops, its devices connect to another one and ask for what they have missed.
`;

/** The parts of a drawing, in the format of Excalidraw. */
type Shape = Record<string, JsonValue>;

const shape = (id: string, order: number, fields: Shape): Shape => ({
  id,
  angle: 0,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'solid',
  strokeWidth: 1,
  strokeStyle: 'solid',
  roughness: 0,
  opacity: 100,
  groupIds: [],
  frameId: null,
  index: `a${order.toString(36)}`,
  roundness: null,
  seed: order + 1,
  version: 1,
  versionNonce: order + 1,
  isDeleted: false,
  boundElements: [],
  updated: 1,
  link: null,
  locked: false,
  ...fields,
});

interface Box {
  id: string;
  x: number;
  y: number;
  words: string;
  color: string;
  link?: string;
}
type Arrow = readonly [from: string, to: string];

const WIDTH = 170;
const HEIGHT = 70;
const GAP = 4;
const arrowId = ([from, to]: Arrow) => `${from}-${to}`;

function drawBox({ id, x, y, words, color, link }: Box, order: number, arrows: readonly Arrow[]) {
  const textWidth = words.length * 8.4;
  const bound = arrows.filter((ends) => ends.includes(id));
  return [
    shape(id, order, {
      type: 'rectangle',
      x,
      y,
      width: WIDTH,
      height: HEIGHT,
      backgroundColor: color,
      roundness: { type: 3 },
      link: link ?? null,
      boundElements: [
        { id: `${id}-text`, type: 'text' },
        ...bound.map((ends) => ({ id: arrowId(ends), type: 'arrow' })),
      ],
    }),
    shape(`${id}-text`, order + 1, {
      type: 'text',
      x: x + (WIDTH - textWidth) / 2,
      y: y + HEIGHT / 2 - 11,
      width: textWidth,
      height: 21.6,
      fontSize: 16,
      fontFamily: 6,
      text: words,
      originalText: words,
      textAlign: 'center',
      verticalAlign: 'middle',
      containerId: id,
      autoResize: true,
      lineHeight: 1.35,
    }),
  ];
}

function drawArrow(ends: Arrow, order: number, boxes: readonly Box[]): Shape {
  const [from, to] = ends.map((end) => boxes.find(({ id }) => id === end)!) as [Box, Box];
  const isDown = from.x === to.x;
  const start = isDown
    ? { x: from.x + WIDTH / 2, y: from.y + HEIGHT + GAP }
    : { x: from.x + WIDTH + GAP, y: from.y + HEIGHT / 2 };
  const end = isDown
    ? { x: to.x + WIDTH / 2, y: to.y - GAP }
    : { x: to.x - GAP, y: to.y + HEIGHT / 2 };
  const width = end.x - start.x;
  const height = end.y - start.y;
  return shape(arrowId(ends), order, {
    type: 'arrow',
    ...start,
    width,
    height,
    points: [
      [0, 0],
      [width, height],
    ],
    lastCommittedPoint: null,
    startBinding: { elementId: from.id, focus: 0, gap: GAP },
    endBinding: { elementId: to.id, focus: 0, gap: GAP },
    startArrowhead: null,
    endArrowhead: 'arrow',
    elbowed: false,
  });
}

function drawingOf(id: Id, now: string, boxes: readonly Box[], arrows: readonly Arrow[]): Drawing {
  const elements = [
    ...boxes.flatMap((box, index) => drawBox(box, index * 2, arrows)),
    ...arrows.map((ends, index) => drawArrow(ends, boxes.length * 2 + index, boxes)),
  ];
  return {
    id,
    content: {
      ...EMPTY_DRAWING,
      formatVersion: 2,
      scene: {
        type: 'excalidraw',
        version: 2,
        source: 'haostudy',
        elements,
        appState: {},
        files: {},
      },
      plainText: boxes.map(({ words }) => words).join('\n'),
    },
    preview: null,
    conflicts: [],
    createdAt: now,
    updatedAt: now,
  };
}

const BLUE = '#a5d8ff';
const GREEN = '#b2f2bb';
const YELLOW = '#ffec99';

const APP: Box = { id: 'app', x: 0, y: 0, words: 'App', color: BLUE };
const SERVER: Box = {
  id: 'server',
  x: 280,
  y: 0,
  words: 'Chat server',
  color: GREEN,
  link: `/notes/${NOTE}`,
};
const CHANNEL: Box = {
  id: 'channel',
  x: 560,
  y: 0,
  words: 'Channel',
  color: YELLOW,
  link: `/articles/${FAN_OUT}`,
};
const LAYERS: readonly { name: string; boxes: readonly Box[]; arrows: readonly Arrow[] }[] = [
  {
    name: 'Overview',
    boxes: [APP, SERVER, { id: 'store', x: 560, y: 0, words: 'Messages', color: YELLOW }],
    arrows: [
      ['app', 'server'],
      ['server', 'store'],
    ],
  },
  {
    name: 'Delivery',
    boxes: [
      APP,
      SERVER,
      CHANNEL,
      { id: 'inbox', x: 280, y: 180, words: 'Inbox', color: YELLOW },
      { id: 'other', x: 840, y: 0, words: 'Other server', color: GREEN },
    ],
    arrows: [
      ['app', 'server'],
      ['server', 'channel'],
      ['server', 'inbox'],
      ['channel', 'other'],
    ],
  },
];

const emptyLine = (id: Id): DocBlock => ({
  id,
  type: 'paragraph',
  props: {},
  content: [],
  children: [],
});

const isDiagram = (block: DocBlock): boolean =>
  block.type === 'paragraph' && documentToPlainText([block]).trim() === DIAGRAM_HERE;

type NewRecord = Omit<StoredRecord, 'batch'>;

/** What the Wiki has in the beginning, so that there is something to try. */
export function exampleRecords(): { records: NewRecord[]; wiki: StoredWikiRecord[] } {
  const now = nowIso();
  const dates = { createdAt: now, updatedAt: now };
  const records: NewRecord[] = [];
  const wiki: StoredWikiRecord[] = [];

  const store = (ownerId: Id, blocks: DocBlock[]): Id => {
    const id = documentIdFor(ownerId);
    const plainText = documentToPlainText(blocks);
    const value = { id, format: 'blocks', formatVersion: 1, blocks, plainText, ...dates } as const;
    records.push({ table: 'documents', id, value });
    return id;
  };
  const write = (ownerId: Id, markdown: string): Id =>
    store(
      ownerId,
      markdownToBlocks(markdown.trim(), ownerId).map((block) =>
        isDiagram(block)
          ? { id: block.id, type: DIAGRAM_BLOCK, props: { diagramId: DIAGRAM }, children: [] }
          : block,
      ),
    );

  const tags: readonly Pick<Topic, 'id' | 'name' | 'color'>[] = [
    { id: 'top_wiki_design', name: 'System design', color: 'blue' },
    { id: 'top_wiki_messaging', name: 'Messaging', color: 'green' },
  ];
  tags.forEach((tag, order) => {
    const value: Topic = { ...tag, description: '', fundamentalConceptIds: [], order, ...dates };
    records.push({ table: 'topics', id: tag.id, value });
  });

  const templateId = 'tpl_wiki_design';
  const headings = markdownToBlocks(HEADINGS.map((text) => `## ${text}`).join('\n\n'), templateId);
  const template: Template = {
    id: templateId,
    name: 'System design',
    documentId: store(
      templateId,
      headings.flatMap((heading) => [heading, emptyLine(`${heading.id}_text`)]),
    ),
    topicIds: [],
    order: 0,
    ...dates,
  };
  records.push({ table: 'templates', id: templateId, value: template });

  const articles: readonly [Id, string, Id[], string][] = [
    [CHAT, 'Design a chat app', ['top_wiki_design'], CHAT_TEXT],
    [FAN_OUT, 'Fan-out', ['top_wiki_design', 'top_wiki_messaging'], FAN_OUT_TEXT],
    [QUEUE, 'Queue or log?', ['top_wiki_messaging'], QUEUE_TEXT],
  ];
  for (const [id, title, topicIds, markdown] of articles) {
    const documentId = write(id, markdown);
    const value: Article = {
      id,
      title,
      documentId,
      topicIds,
      subpageIds: [],
      order: 0,
      ...dates,
    };
    wiki.push({ table: 'articles', id, value });
  }

  const diagram: Diagram = {
    id: DIAGRAM,
    ownerType: 'article',
    ownerId: CHAT,
    name: 'Architecture',
    order: 0,
    ...dates,
  };
  wiki.push({ table: 'diagrams', id: DIAGRAM, value: diagram });
  const documentId = write(NOTE, NOTE_TEXT);
  const note: BoxNote = {
    id: NOTE,
    diagramId: DIAGRAM,
    title: 'Chat server',
    documentId,
    ...dates,
  };
  wiki.push({ table: 'boxNotes', id: NOTE, value: note });

  LAYERS.forEach(({ name, boxes, arrows }, order) => {
    const drawing = drawingOf(`drw_example_${order}`, now, boxes, arrows);
    records.push({ table: 'drawings', id: drawing.id, value: drawing });
    const id = `lay_example_${order}`;
    const layer: DiagramLayer = {
      id,
      diagramId: DIAGRAM,
      name,
      drawingId: drawing.id,
      order,
      ...dates,
    };
    wiki.push({ table: 'layers', id, value: layer });
  });
  const whole = exampleTemplate(now);
  return {
    records: [...records, ...whole.records],
    wiki: [...wiki, ...whole.wiki],
  };
}

/** A whole article to begin with: the headings of a design problem, and a diagram with two empty layers. */
export function exampleTemplate(now = nowIso()): {
  records: Omit<StoredRecord, 'batch'>[];
  wiki: StoredWikiRecord[];
} {
  const dates = { createdAt: now, updatedAt: now };
  const id = 'art_example_template';
  const diagramId = 'dgm_example_template';
  const markdown = HEADINGS.map((text) => `## ${text}`).join('\n\n');
  const blocks = markdownToBlocks(markdown, id).flatMap((heading, index): DocBlock[] => [
    heading,
    ...(HEADINGS[index] === 'High-level design'
      ? [{ id: `${id}_diagram`, type: DIAGRAM_BLOCK, props: { diagramId }, children: [] }]
      : []),
    emptyLine(`${heading.id}_text`),
  ]);
  const documentId = documentIdFor(id);
  const document = {
    id: documentId,
    format: 'blocks',
    formatVersion: 1,
    blocks,
    plainText: documentToPlainText(blocks),
    ...dates,
  } as const;
  const article: Article = {
    id,
    title: 'System design',
    documentId,
    isTemplate: true,
    topicIds: [],
    subpageIds: [],
    order: 0,
    ...dates,
  };
  const diagram: Diagram = {
    id: diagramId,
    ownerType: 'article',
    ownerId: id,
    name: 'Architecture',
    order: 0,
    ...dates,
  };
  const layers = ['Overview', 'Details'].map((name, order) => {
    const drawing: Drawing = {
      id: `drw_example_template_${order}`,
      content: EMPTY_DRAWING,
      preview: null,
      conflicts: [],
      ...dates,
    };
    const layerId = `lay_example_template_${order}`;
    const layer: DiagramLayer = {
      id: layerId,
      diagramId,
      name,
      drawingId: drawing.id,
      order,
      ...dates,
    };
    return { drawing, layer };
  });
  return {
    records: [
      { table: 'documents', id: documentId, value: document },
      ...layers.map(
        ({ drawing }) => ({ table: 'drawings', id: drawing.id, value: drawing }) as const,
      ),
    ],
    wiki: [
      { table: 'articles', id, value: article },
      { table: 'diagrams', id: diagramId, value: diagram },
      ...layers.map(({ layer }) => ({ table: 'layers', id: layer.id, value: layer }) as const),
    ],
  };
}

import {
  EMPTY_DRAWING,
  EMPTY_GRAPH,
  EMPTY_MINDMAP,
  readElements,
  suggestNodeSize,
  wordsOnGraph,
  wordsOnMindmap,
  wordsOnScene,
  writeGraph,
  writeMindmap,
  type Branch,
  type ColorName,
  type Graph,
  type GraphArrow,
  type GraphNode,
  type JsonValue,
  type Mindmap,
} from '@/domain';
import type { ExampleDrawing } from './content';

const leadTo = (concept: string): string => `/concepts/cpt_${concept}`;

/** With its middle at this place. One that leads to a concept is called like it. */
const node = (
  id: string,
  text: string,
  [x, y]: readonly [x: number, y: number],
  { concept, ...look }: Partial<GraphNode> & { concept?: string } = {},
): GraphNode => {
  const size = suggestNodeSize(text);
  return {
    id,
    text,
    x: x - size.width / 2,
    y: y - size.height / 2,
    ...size,
    shape: 'rounded',
    ...(concept && { link: leadTo(concept), isNamed: true }),
    ...look,
  };
};

const arrow = (from: string, to: string, text: string, note?: string): GraphArrow => ({
  id: `${from}--${to}`,
  from,
  to,
  text,
  ...(note && { note }),
});

const graph = (id: string, { hiddenLineIds = [], ...drawn }: Partial<Graph>): ExampleDrawing => {
  const all: Graph = { nodes: [], arrows: [], frames: [], ...drawn, hiddenLineIds };
  return {
    id,
    content: { ...EMPTY_GRAPH, scene: writeGraph(all), plainText: wordsOnGraph(all) },
  };
};

const inPlane = { frameId: 'plane' };
const onNode = { frameId: 'node' };

/** Lines between concepts are not here: they appear by themselves. */
const HOW_KUBERNETES_WORKS = graph('drw_how-kubernetes-works', {
  frames: [
    { id: 'plane', title: 'Control plane', color: 'orange', x: 0, y: 140, width: 620, height: 300 },
    {
      id: 'node',
      title: 'A node, one of many',
      color: 'blue',
      x: 0,
      y: 560,
      width: 620,
      height: 170,
    },
  ],
  nodes: [
    node('you', 'You, with kubectl', [310, 40], {
      shape: 'pill',
      note: 'You only say **what** you want, never how to get there.',
    }),
    node('api', 'API server', [310, 220], { concept: 'api-server', color: 'orange', ...inPlane }),
    node('etcd', 'etcd', [530, 220], {
      concept: 'etcd',
      note: 'If this is gone, the whole cluster is forgotten.\n\n- Three or five machines\n- **Make backups**',
      ...inPlane,
    }),
    node('scheduler', 'Scheduler', [110, 370], { concept: 'scheduler', ...inPlane }),
    node('controller', 'Controller', [510, 370], { concept: 'controller', ...inPlane }),
    node('kubelet', 'Kubelet', [110, 650], { concept: 'kubelet', ...onNode }),
    node('pod', 'Pod', [430, 650], { concept: 'pod', color: 'blue', ...onNode }),
    node('deployment', 'Deployment', [820, 370], {
      concept: 'deployment-concept',
      note: 'It has a graph of its own on its page: what happens with a new version.',
    }),
    node('replicas', 'ReplicaSet', [820, 510], { concept: 'replica-set' }),
    node('service', 'Service', [820, 650], { concept: 'k8s-service' }),
    node('browser', 'Somebody with a browser', [820, 790], { shape: 'pill' }),
  ],
  arrows: [
    arrow(
      'you',
      'api',
      'what should be',
      'A file such as `deployment.yaml`. Send it again after a change.',
    ),
    arrow('browser', 'service', 'opens the website'),
  ],
});

const ROLLING_UPDATE = graph('drw_rolling-update', {
  nodes: [
    node('deployment', 'Deployment', [320, 30], {
      concept: 'deployment-concept',
      color: 'blue',
    }),
    node('old', 'Old version\n3 → 2 → 1 → 0 Pods', [110, 180], { color: 'gray' }),
    node('new', 'New version\n0 → 1 → 2 → 3 Pods', [530, 180], {
      color: 'green',
      note: '`maxSurge: 1` means: one more than needed, for a moment.',
    }),
    node('probes', 'Liveness and readiness', [530, 330], { concept: 'probes' }),
    node('service', 'Service', [110, 330], { concept: 'k8s-service' }),
  ],
  arrows: [
    arrow('deployment', 'old', 'makes smaller'),
    arrow('deployment', 'new', 'makes larger'),
    arrow('probes', 'new', 'says when it is ready'),
    arrow('service', 'old', 'sends requests to'),
    arrow('service', 'new', 'sends requests to'),
  ],
});

const branch = (
  text: string,
  {
    concept,
    children = [],
    ...rest
  }: Partial<Omit<Branch, 'text'>> & { concept?: string } = {},
): Branch => ({
  id: text.toLowerCase().replace(/\W+/g, '-'),
  text,
  ...(concept && { link: leadTo(concept), isNamed: true }),
  ...rest,
  children,
});

const main = (
  text: string,
  side: 'left' | 'right',
  tone: ColorName,
  more: Parameters<typeof branch>[1],
): Branch => branch(text, { side, tone, ...more });

const mindmap = (id: string, map: Mindmap): ExampleDrawing => ({
  id,
  content: { ...EMPTY_MINDMAP, scene: writeMindmap(map), plainText: wordsOnMindmap(map) },
});

const JAVA_MEMORY = mindmap('drw_java-memory', {
  root: branch('Java memory', {
    children: [
      main('Heap', 'right', 'blue', {
        note: 'All threads share it. Its size is `-Xmx`.',
        children: [
          branch('Young', {
            children: [branch('Eden: new objects'), branch('Survivor: still here after a round')],
          }),
          branch('Old', { note: 'Only what has survived several rounds comes here.' }),
        ],
      }),
      main('Stack', 'right', 'green', {
        children: [branch('One for each thread'), branch('Calls and local variables')],
      }),
      main('Garbage collector', 'left', 'orange', {
        concept: 'garbage-collector',
        children: [branch('G1: the default'), branch('ZGC: shortest pauses')],
      }),
      main('When it is full', 'left', 'red', {
        children: [branch('OutOfMemoryError'), branch('StackOverflowError')],
      }),
      main('Outside of the heap', 'left', 'purple', {
        children: [branch('Metaspace: classes'), branch('Direct buffers')],
      }),
    ],
  }),
  lines: [{ id: 'cleans', from: 'garbage-collector', to: 'young', text: 'cleans often' }],
});

const THIS_YEAR = mindmap('drw_this-year', {
  root: branch('This year', {
    children: [
      main('See something new', 'right', 'teal', {
        children: [branch('Trip to Japan', { concept: 'trip-to-japan' })],
      }),
      main('Feel well', 'right', 'pink', {
        children: [
          branch('Run 5 km without a break', { concept: 'run-5-km' }),
          branch('Sleep before midnight', { note: 'At least from Sunday to Thursday.' }),
        ],
      }),
      main('Less worry', 'left', 'amber', {
        children: [branch('Money for bad days', { concept: 'money-for-bad-days' })],
      }),
    ],
  }),
  lines: [],
});

/** What every element of Excalidraw has. */
const element = (id: string, type: string, seed: number) => ({
  id,
  type,
  angle: 0,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'solid',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  opacity: 100,
  groupIds: [],
  frameId: null,
  roundness: null as { type: number } | null,
  seed,
  version: 1,
  versionNonce: seed,
  isDeleted: false,
  updated: 1,
  link: null as string | null,
  locked: false,
});

const LINE_HEIGHT = 1.25;
const FONT_SIZE = 20;

const words = (id: string, containerId: string, text: string, middle: readonly [number, number]) => {
  const lines = text.split('\n');
  const width = Math.max(...lines.map(({ length }) => length)) * 10;
  const height = lines.length * FONT_SIZE * LINE_HEIGHT;
  return {
    ...element(id, 'text', id.length),
    x: middle[0] - width / 2,
    y: middle[1] - height / 2,
    width,
    height,
    boundElements: [],
    text,
    originalText: text,
    containerId,
    fontSize: FONT_SIZE,
    fontFamily: 5,
    textAlign: 'center',
    verticalAlign: 'middle',
    autoResize: true,
    lineHeight: LINE_HEIGHT,
  };
};

interface SketchedShape {
  id: string;
  text: string;
  at: readonly [x: number, y: number];
  type?: 'rectangle' | 'ellipse';
  background?: string;
  concept?: string;
  note?: string;
}
const SHAPE = { width: 190, height: 80 };

/** Shapes of one size with their words, and straight arrows between them. */
function sketch(
  id: string,
  shapes: readonly SketchedShape[],
  arrows: readonly (readonly [from: string, to: string, text?: string])[],
): ExampleDrawing {
  const middleOf = new Map(shapes.map((shape) => [shape.id, shape.at]));
  const drawnArrows = arrows.map(([from, to, text]) => {
    const [start, end] = [middleOf.get(from)!, middleOf.get(to)!];
    const isLevel = start[1] === end[1];
    const gap = 8;
    const reach = (isLevel ? SHAPE.width : SHAPE.height) / 2 + gap;
    const along = isLevel ? 0 : 1;
    const direction = Math.sign(end[along] - start[along]);
    const shift = (point: readonly [number, number], by: number): [number, number] =>
      isLevel ? [point[0] + by, point[1]] : [point[0], point[1] + by];
    const [first, last] = [shift(start, reach * direction), shift(end, -reach * direction)];
    return { id: `${from}-to-${to}`, from, to, text, first, last, gap };
  });
  const elements = [
    ...shapes.flatMap(({ id: shapeId, text, at, type, background, concept, note }, index) => [
      {
        ...element(shapeId, type ?? 'rectangle', index + 1),
        x: at[0] - SHAPE.width / 2,
        y: at[1] - SHAPE.height / 2,
        ...SHAPE,
        backgroundColor: background ?? 'transparent',
        roundness: type === 'ellipse' ? { type: 2 } : { type: 3 },
        link: concept ? leadTo(concept) : null,
        ...(note && { customData: { note } }),
        boundElements: [
          { id: `${shapeId}-words`, type: 'text' },
          ...drawnArrows
            .filter(({ from, to }) => from === shapeId || to === shapeId)
            .map((drawn) => ({ id: drawn.id, type: 'arrow' })),
        ],
      },
      words(`${shapeId}-words`, shapeId, text, at),
    ]),
    ...drawnArrows.flatMap(({ id: arrowId, from, to, text, first, last, gap }, index) => {
      const size = [last[0] - first[0], last[1] - first[1]] as const;
      const middle = [first[0] + size[0] / 2, first[1] + size[1] / 2] as const;
      return [
        {
          ...element(arrowId, 'arrow', index + 50),
          x: first[0],
          y: first[1],
          width: Math.abs(size[0]),
          height: Math.abs(size[1]),
          points: [[0, 0], size],
          lastCommittedPoint: null,
          startBinding: { elementId: from, focus: 0, gap },
          endBinding: { elementId: to, focus: 0, gap },
          startArrowhead: null,
          endArrowhead: 'arrow',
          elbowed: false,
          boundElements: text ? [{ id: `${arrowId}-words`, type: 'text' }] : [],
        },
        ...(text ? [words(`${arrowId}-words`, arrowId, text, middle)] : []),
      ];
    }),
  ];
  const scene = {
    type: 'excalidraw',
    version: 2,
    source: 'haostudy',
    elements,
    appState: { viewBackgroundColor: '#ffffff' },
    files: {},
  } as unknown as JsonValue;
  return {
    id,
    content: {
      ...EMPTY_DRAWING,
      formatVersion: 2,
      scene,
      plainText: wordsOnScene(readElements(scene)),
    },
  };
}

const TICKETMASTER = sketch(
  'drw_ticketmaster',
  [
    { id: 'browser', text: 'Browser', at: [95, 200] },
    {
      id: 'room',
      text: 'Waiting room',
      at: [395, 200],
      background: '#ffec99',
      note: 'Only for very large events. It gives everybody a **number**, and lets in as many as the database can take.',
    },
    { id: 'booking', text: 'Booking', at: [695, 200], background: '#a5d8ff' },
    { id: 'cache', text: 'Cache', at: [695, 40], concept: 'cache', background: '#ffc9c9' },
    { id: 'seats', text: 'Seats\n(PostgreSQL)', at: [995, 200], type: 'ellipse' },
    { id: 'payment', text: 'Payment', at: [695, 360], concept: 'idempotency-key' },
  ],
  [
    ['browser', 'room'],
    ['room', 'booking', 'let in'],
    ['booking', 'cache', 'events'],
    ['booking', 'seats', 'hold'],
    ['booking', 'payment', 'pay'],
  ],
);

export const TECH_DRAWINGS: readonly ExampleDrawing[] = [
  HOW_KUBERNETES_WORKS,
  ROLLING_UPDATE,
  JAVA_MEMORY,
  TICKETMASTER,
];
export const LIFE_DRAWINGS: readonly ExampleDrawing[] = [THIS_YEAR];

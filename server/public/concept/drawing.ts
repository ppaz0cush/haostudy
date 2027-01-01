import type { PublicDrawing, PublicLine } from '@/contract';
import {
  branchesIn,
  buildAdjacency,
  conceptBranches,
  EMPTY_DRAWING,
  GRAPH_FORMAT,
  linesBetween,
  linesOn,
  MINDMAP_FORMAT,
  noteOfElement,
  readElements,
  readGraph,
  readMindmap,
  type Branch,
  type DrawingContent,
  type GraphArrow,
  type GraphFrame,
  type GraphNode,
  type Id,
  type JsonValue,
  type MapLine,
  type Mindmap,
  type Relationship,
  type RelationshipType,
} from '@/domain';
import { conceptMeant, publicNote, type LinkFor } from './links';

/*
 * What strangers get of a drawing. As in `text.ts`, this is a list of what is sent: for each kind of drawing, the properties of everything on it. Of a concept, they get the name that a
 * node shows, and its id only when its page is public. To connect lines with nodes, each concept has a number here.
 */

/**
 * What becomes of each property: it is sent as it is, it is looked up or written anew below, or it stays at home. The compiler asks for a decision when something on a drawing gets
 * another one.
 */
type Decisions<T> = Readonly<Record<keyof Required<T>, 'sent' | 'looked up' | 'kept back'>>;

const sent = 'sent';
const box = { x: sent, y: sent, width: sent, height: sent } as const;
const GRAPH_NODE: Decisions<GraphNode> = {
  ...box,
  id: sent,
  shape: sent,
  color: sent,
  text: 'looked up',
  link: 'looked up',
  note: 'looked up',
  isNamed: 'kept back',
  // It decides nothing about how the graph looks.
  frameId: 'kept back',
};
const GRAPH_ARROW: Decisions<GraphArrow> = {
  id: sent,
  from: sent,
  to: sent,
  text: sent,
  typeId: 'looked up',
  note: 'looked up',
};
const GRAPH_FRAME: Decisions<GraphFrame> = { ...box, id: sent, title: sent, color: sent };
const BRANCH: Decisions<Branch> = {
  id: sent,
  side: sent,
  tone: sent,
  isBoxed: sent,
  isLoose: sent,
  at: sent,
  text: 'looked up',
  children: 'looked up',
  link: 'looked up',
  note: 'looked up',
  isNamed: 'kept back',
  // Nobody can open a folded branch there, so all of them are open, as in a picture.
  isFolded: 'kept back',
};
const MAP_LINE: Decisions<MapLine> = {
  id: sent,
  from: sent,
  to: sent,
  text: sent,
  note: 'looked up',
};
const MAP: Decisions<Mindmap> = {
  isFree: sent,
  center: sent,
  hidesConnections: sent,
  root: 'looked up',
  lines: 'looked up',
};

/** Of Excalidraw, whose elements have much more than that. Nothing that shows a part of a website. */
const ELEMENT_TYPES: readonly string[] = [
  'rectangle',
  'ellipse',
  'diamond',
  'arrow',
  'line',
  'freedraw',
  'text',
  'image',
  'frame',
  'magicframe',
];
// prettier-ignore
const ELEMENT: readonly string[] = [
  'id', 'type', 'x', 'y', 'width', 'height', 'angle', 'index', 'seed', 'strokeColor', 'backgroundColor',
  'fillStyle', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity', 'roundness', 'groupIds', 'frameId', 'boundElements',
  'containerId', 'text', 'originalText', 'fontSize', 'fontFamily', 'textAlign', 'verticalAlign', 'autoResize', 'lineHeight',
  'points', 'pressures', 'simulatePressure', 'startBinding', 'endBinding', 'startArrowhead', 'endArrowhead', 'elbowed',
  'fileId', 'status', 'scale', 'crop', 'name',
];

/** What a drawing shows of the concepts that it leads to. */
export interface ShownKnowledge {
  titleOf: (conceptId: Id) => string | undefined;
  /** Between the concepts on it, in any order. */
  relationships: readonly Relationship[];
  kinds: readonly RelationshipType[];
  linkFor: LinkFor;
  /** The net for words, which `send.ts` puts below everything (`createNet`). Here, it is only for words that are stored twice. */
  clean: (text: string) => string;
}

const pick = (part: object, names: readonly string[]): Record<string, JsonValue | undefined> => {
  const values = part as Record<string, JsonValue | undefined>;
  return Object.fromEntries(
    names.flatMap((name) => (values[name] === undefined ? [] : [[name, values[name]]])),
  );
};
const only = <T extends object>(part: T, decisions: Decisions<T>) =>
  pick(
    part,
    Object.entries(decisions).flatMap(([name, decision]) => (decision === 'sent' ? [name] : [])),
  );

/** Null for a kind of drawing about which nobody has decided yet. */
export function publicDrawing(
  content: DrawingContent,
  knowledge: ShownKnowledge,
): PublicDrawing | null {
  const { format } = content;
  const teller = Object.hasOwn(KINDS, format) && KINDS[format];
  if (!teller) return null;
  const names = createNames(knowledge.linkFor);
  if (content.scene === null) {
    return { content: { format, scene: null, files: {} }, concepts: [], lines: [], kinds: [] };
  }
  const { scene, files = {}, shown = [], drawn = [] } = teller(content, knowledge, names);
  const used = new Set([...drawn, ...shown.map(({ relationship }) => relationship)].map(({ typeId }) => typeId)); // prettier-ignore
  const kinds = knowledge.kinds.filter(({ id }) => used.has(id));
  const nameOfKind = new Map(kinds.map(({ id }, index) => [id, `kind${index}`]));
  /** The words of each kind that stand on some line, in one direction or the other. */
  const words = new Set([
    ...drawn.flatMap(({ text, typeId }) => (text ? [] : [`name of ${typeId}`])),
    ...shown.flatMap(({ relationship: { typeId, label, directed }, words: shownWords }) => {
      if (shownWords === 'none' || (shownWords === 'outgoing' && label)) return [];
      return [`${shownWords === 'incoming' && directed ? 'inverse name' : 'name'} of ${typeId}`];
    }),
  ]);
  const arrowKinds = (arrows: unknown) =>
    Array.isArray(arrows)
      ? arrows.map(({ typeId, ...arrow }: { typeId?: Id }) => ({
          ...arrow,
          ...(nameOfKind.has(typeId ?? '') && { typeId: nameOfKind.get(typeId!) }),
        }))
      : undefined;
  return {
    content: {
      format,
      scene: { ...scene, ...('arrows' in scene && { arrows: arrowKinds(scene.arrows) }) },
      files,
    },
    concepts: names.public(),
    lines: shown.map(
      ({ relationship, words: shownWords, hasNote }, index) =>
        ({
          id: `line${index}`,
          sourceId: names.of(relationship.sourceId),
          targetId: names.of(relationship.targetId),
          typeId: nameOfKind.get(relationship.typeId) ?? '',
          directed: relationship.directed,
          label: shownWords === 'outgoing' ? relationship.label : '',
          note: hasNote ? publicNote(relationship.note, knowledge.linkFor) : '',
        }) satisfies PublicLine,
    ),
    kinds: kinds.map(({ id, name, inverseName, color, line }) => ({
      id: nameOfKind.get(id)!,
      name: words.has(`name of ${id}`) ? name : '',
      inverseName: words.has(`inverse name of ${id}`) ? inverseName : '',
      color,
      line,
    })),
  };
}

/** What a concept is called in the answer: by its id when its page is public, and otherwise by a number. */
function createNames(linkFor: LinkFor) {
  const names = new Map<Id, string>();
  const isPublic = (id: Id) => linkFor(`/concepts/${id}`) !== null;
  const of = (id: Id): string => {
    const name = names.get(id) ?? (isPublic(id) ? id : `concept${names.size}`);
    names.set(id, name);
    return name;
  };
  return {
    of,
    /** What a node or an element has for these, if anything. */
    partsOf: (
      { link, note }: { link?: string | null | undefined; note?: string | undefined },
      { onlyPublic = false } = {},
    ): Record<string, JsonValue> => {
      const id = link ? conceptMeant(link) : null;
      const words = note ? publicNote(note, linkFor) : '';
      return {
        ...(id && (!onlyPublic || isPublic(id)) && { link: `/concepts/${of(id)}` }),
        ...(words && { note: words }),
      };
    },
    public: () => [...names].flatMap(([id, name]) => (id === name ? [{ id }] : [])),
  };
}

interface Told {
  scene: Record<string, JsonValue | undefined>;
  files?: Record<string, Id>;
  /** The lines between concepts that are drawn on it. */
  shown?: readonly VisibleLine[];
  /** Arrows that only this drawing has. */
  drawn?: readonly Pick<GraphArrow, 'text' | 'typeId'>[];
}
/** A line between concepts, and what somebody sees of it who cannot change the drawing. */
interface VisibleLine {
  relationship: Relationship;
  /** Its own words or those of its kind, read from its source or from its target (`connectionPhrase`). */
  words: 'outgoing' | 'incoming' | 'none';
  hasNote: boolean;
}
type Teller = (
  content: DrawingContent,
  knowledge: ShownKnowledge,
  names: ReturnType<typeof createNames>,
) => Told;

/** The words that a node shows now. Nobody is told what its concept is really called when the user has written something else. */
function wordsOf(
  { text, link, isNamed }: { text: string; link?: string; isNamed?: boolean },
  { titleOf }: ShownKnowledge,
): string {
  const id = isNamed && link ? conceptMeant(link) : null;
  return (id && titleOf(id)) || text;
}

/** An arrow without one of its ends is not drawn. It can be left over in the data. */
const withBothEnds = <T extends { from: string; to: string }>(
  lines: readonly T[],
  ends: readonly { id: string }[],
): T[] => {
  const ids = new Set(ends.map(({ id }) => id));
  return lines.filter(({ from, to }) => ids.has(from) && ids.has(to));
};

const tellGraph: Teller = ({ scene }, knowledge, names) => {
  const graph = readGraph(scene);
  const arrows = withBothEnds(graph.arrows, graph.nodes);
  return {
    scene: {
      nodes: graph.nodes.map((node) => ({
        ...only(node, GRAPH_NODE),
        text: wordsOf(node, knowledge),
        ...names.partsOf(node),
      })),
      arrows: arrows.map((arrow) => ({
        ...only(arrow, GRAPH_ARROW),
        ...(arrow.typeId && { typeId: arrow.typeId }),
        ...names.partsOf({ note: arrow.note }),
      })),
      frames: graph.frames.map((frame) => only(frame, GRAPH_FRAME)),
    },
    shown: linesOn(graph, buildAdjacency(knowledge.relationships)).map(({ relationship }) => ({
      relationship,
      words: 'outgoing',
      hasNote: true,
    })),
    drawn: arrows,
  };
};

const tellMindmap: Teller = ({ scene }, knowledge, names) => {
  const map = readMindmap(scene);
  const branches = branchesIn(map.root);
  const parents = new Map(
    branches.flatMap(({ id, children }) => children.map((child) => [child.id, id] as const)),
  );
  const loose = new Set(branches.flatMap(({ id, isLoose }) => (isLoose ? [id] : [])));
  const hangsOn = (id: string, parentId: string) => parents.get(id) === parentId && !loose.has(id);
  const shown = map.hidesConnections
    ? []
    : linesBetween(conceptBranches(map), buildAdjacency(knowledge.relationships));
  return {
    scene: {
      ...only(map, MAP),
      branches: branches.map((branch) => ({
        ...only(branch, BRANCH),
        ...(parents.has(branch.id) && { parent: parents.get(branch.id)! }),
        text: wordsOf(branch, knowledge),
        ...names.partsOf(branch),
      })),
      lines: withBothEnds(map.lines, branches).map((line) => ({
        ...only(line, MAP_LINE),
        ...names.partsOf({ note: line.note }),
        // Its words only appear with its note. On the canvas, they do when somebody chooses it.
        text: line.note ? line.text : '',
      })),
    },
    shown: shown.map(({ relationship, from, to }): VisibleLine => {
      // Between a branch and the one above it, its words stand on the line that is there anyway, and nothing shows its note.
      if (hangsOn(to, from)) return { relationship, words: 'outgoing', hasNote: false };
      if (hangsOn(from, to)) return { relationship, words: 'incoming', hasNote: false };
      const hasNote = relationship.note !== '';
      return { relationship, words: hasNote ? 'outgoing' : 'none', hasNote };
    }),
  };
};

/** The words as they were written, when something in them is for him alone: with the line breaks that Excalidraw adds, nobody would find it. */
function wordsIn(
  element: object,
  { clean }: ShownKnowledge,
): { text: string; originalText: string } | null {
  const { originalText } = element as { originalText?: string };
  const text = originalText === undefined ? undefined : clean(originalText);
  return text === undefined || text === originalText ? null : { text, originalText: text };
}

const tellExcalidraw: Teller = ({ scene, files }, knowledge, names) => {
  const shown = [...readElements(scene).values()].filter(
    (element) =>
      ELEMENT_TYPES.includes(element.type) && !(element as { isDeleted?: boolean }).isDeleted,
  );
  const used = new Set(shown.flatMap((element) => (element as { fileId?: string }).fileId ?? []));
  const { appState } = scene as { appState?: object };
  return {
    scene: {
      elements: shown.map((element) => {
        // There, a link that leads nowhere would say that it is one.
        const { link, ...note } = names.partsOf(
          { link: element.link, note: noteOfElement(element) },
          { onlyPublic: true },
        );
        return {
          ...pick(element, ELEMENT),
          ...wordsIn(element, knowledge),
          link: link ?? null,
          ...(Object.keys(note).length > 0 && { customData: note }),
        };
      }),
      appState: pick(appState ?? {}, ['viewBackgroundColor']),
    },
    files: Object.fromEntries(Object.entries(files ?? {}).filter(([fileId]) => used.has(fileId))),
  };
};

const KINDS: Readonly<Record<string, Teller>> = {
  [GRAPH_FORMAT]: tellGraph,
  [MINDMAP_FORMAT]: tellMindmap,
  [EMPTY_DRAWING.format]: tellExcalidraw,
};

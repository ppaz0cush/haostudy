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
  type ShownLine,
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
  'id', 'type', 'x', 'y', 'width', 'height', 'angle', 'index', 'seed', 'isDeleted', 'strokeColor', 'backgroundColor',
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
  const teller = KINDS[content.format];
  if (!teller) return null;
  const { format } = content;
  const names = createNames(knowledge.linkFor);
  if (content.scene === null) {
    return { content: { format, scene: null, files: {} }, concepts: [], lines: [], kinds: [] };
  }
  const { scene, files = {}, shown = [], kindIds = [] } = teller(content, knowledge, names);
  const kindsUsed = new Set([...kindIds, ...shown.map(({ relationship }) => relationship.typeId)]);
  const kinds = knowledge.kinds.filter(({ id }) => kindsUsed.has(id));
  const nameOfKind = new Map(kinds.map(({ id }, index) => [id, `kind${index}`]));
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
      ({ relationship: { sourceId, targetId, typeId, directed, label, note } }, index) =>
        ({
          id: `line${index}`,
          sourceId: names.of(sourceId),
          targetId: names.of(targetId),
          typeId: nameOfKind.get(typeId) ?? '',
          directed,
          label,
          note: publicNote(note, knowledge.linkFor),
        }) satisfies PublicLine,
    ),
    kinds: kinds.map(({ id, name, inverseName, color, line }) => ({
      id: nameOfKind.get(id)!,
      name,
      inverseName,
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
  shown?: readonly ShownLine[];
  /** Kinds of lines that only this drawing has. */
  kindIds?: readonly Id[];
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

const tellGraph: Teller = ({ scene }, knowledge, names) => {
  const graph = readGraph(scene);
  return {
    scene: {
      nodes: graph.nodes.map((node) => ({
        ...only(node, GRAPH_NODE),
        text: wordsOf(node, knowledge),
        ...names.partsOf(node),
      })),
      arrows: graph.arrows.map((arrow) => ({
        ...only(arrow, GRAPH_ARROW),
        ...(arrow.typeId && { typeId: arrow.typeId }),
        ...names.partsOf({ note: arrow.note }),
      })),
      frames: graph.frames.map((frame) => only(frame, GRAPH_FRAME)),
    },
    shown: linesOn(graph, buildAdjacency(knowledge.relationships)),
    kindIds: graph.arrows.flatMap(({ typeId }) => typeId ?? []),
  };
};

const tellMindmap: Teller = ({ scene }, knowledge, names) => {
  const map = readMindmap(scene);
  const parents = new Map(
    branchesIn(map.root).flatMap(({ id, children }) =>
      children.map((child) => [child.id, id] as const),
    ),
  );
  return {
    scene: {
      ...only(map, MAP),
      branches: branchesIn(map.root).map((branch) => ({
        ...only(branch, BRANCH),
        ...(parents.has(branch.id) && { parent: parents.get(branch.id)! }),
        text: wordsOf(branch, knowledge),
        ...names.partsOf(branch),
      })),
      lines: map.lines.map((line) => ({
        ...only(line, MAP_LINE),
        ...names.partsOf({ note: line.note }),
      })),
    },
    shown: map.hidesConnections
      ? []
      : linesBetween(conceptBranches(map), buildAdjacency(knowledge.relationships)),
  };
};

const tellExcalidraw: Teller = ({ scene, files }, _, names) => {
  const shown = [...readElements(scene).values()].filter(({ type }) =>
    ELEMENT_TYPES.includes(type),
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

import { conceptOfLink } from './document/links';
import {
  EMPTY_DRAWING,
  GRAPH_FORMAT,
  MINDMAP_FORMAT,
  type DrawingContent,
  type Id,
  type JsonValue,
} from './entities';
import {
  isInElement,
  isSceneArrow,
  noteOfElement,
  readElements,
  wordsOfElement,
} from './excalidraw';
import { readGraph } from './graph';
import { branchesIn, readMindmap } from './mindmap';

/** One thing on a drawing, whichever kind of drawing it is. */
export interface DrawnNode {
  id: string;
  /** Of one that is called like its concept, the title from when the drawing was changed last. */
  text: string;
  /** Markdown with the few things that a note can have. Empty when there is none. */
  note: string;
  /** What it leads to. Nobody has looked whether that still exists. */
  conceptId: Id | null;
}

interface Stored {
  id: string;
  text: string;
  note?: string;
  link?: string | null;
}

/** What is on a drawing, and what is drawn between it. */
type Reader = (scene: JsonValue) => { nodes: readonly Stored[]; arrows: readonly Stored[] };

const READERS: Readonly<Record<string, Reader>> = {
  [GRAPH_FORMAT]: readGraph,
  [MINDMAP_FORMAT](scene) {
    const { root, lines } = readMindmap(scene);
    return { nodes: branchesIn(root), arrows: lines };
  },
  [EMPTY_DRAWING.format](scene) {
    const elements = readElements(scene);
    const all = [...elements.values()]
      .filter((element) => !isInElement(element, elements))
      .map((element) => ({
        id: element.id,
        text: wordsOfElement(element, elements),
        note: noteOfElement(element),
        link: element.link,
        // Excalidraw lets an arrow lead somewhere. Whoever asks what leads to a concept has to find it.
        isArrow: isSceneArrow(element) && !(element.link && conceptOfLink(element.link)),
      }));
    const { arrows = [], nodes = [] } = Object.groupBy(all, ({ isArrow }) =>
      isArrow ? 'arrows' : 'nodes',
    );
    return { nodes, arrows };
  },
};

const read = ({ format, scene }: Pick<DrawingContent, 'format' | 'scene'>) =>
  scene === null ? undefined : READERS[format]?.(scene);

/** Without those that say nothing and lead nowhere, such as a stroke of the pen. */
const asNodes = (stored: readonly Stored[] = []): DrawnNode[] =>
  stored.flatMap(({ id, text, note = '', link }) => {
    const conceptId = link ? conceptOfLink(link) : null;
    return text.trim() || note.trim() || conceptId ? [{ id, text, note, conceptId }] : [];
  });

/** What is on a drawing. Nothing for a kind that this version does not know. */
export const nodesIn = (content: Pick<DrawingContent, 'format' | 'scene'>): DrawnNode[] =>
  asNodes(read(content)?.nodes);

/** The arrows and lines that are only drawn, as far as they have words or a note. Lines between concepts belong to no drawing. */
export const arrowsIn = (
  content: Pick<DrawingContent, 'format' | 'scene'>,
): Omit<DrawnNode, 'conceptId'>[] =>
  asNodes(read(content)?.arrows).map(({ id, text, note }) => ({ id, text, note }));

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
  changeElements,
  isInElement,
  isSceneArrow,
  noteOfElement,
  readElements,
  withNote,
  wordsOfElement,
  wordsOnScene,
} from './excalidraw';
import { changeGraph, readGraph, setNoteOn, wordsOnGraph, writeGraph } from './graph';
import { branchesIn, changeMap, readMindmap, wordsOnMindmap, writeMindmap } from './mindmap';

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

const newNonce = () => Math.floor(Math.random() * 2 ** 31);

/** The drawing with another note on one of its nodes or arrows, as if it had been written on its canvas. An empty one takes it away. */
export function changeNote(content: DrawingContent, id: string, note: string): DrawingContent {
  const { format, scene } = content;
  switch (format) {
    case GRAPH_FORMAT: {
      const graph = changeGraph(readGraph(scene), (copy) => setNoteOn(copy, id, note));
      return { ...content, scene: writeGraph(graph), plainText: wordsOnGraph(graph) };
    }
    case MINDMAP_FORMAT: {
      const map = changeMap(readMindmap(scene), ({ root, lines }) => {
        for (const one of [...branchesIn(root), ...lines]) {
          if (one.id !== id) continue;
          if (note.trim()) one.note = note;
          else delete one.note;
        }
      });
      return { ...content, scene: writeMindmap(map), plainText: wordsOnMindmap(map) };
    }
    case EMPTY_DRAWING.format: {
      const next = changeElements(scene, (one) =>
        // A canvas that is open notices only what has another version.
        one.id === id
          ? { ...withNote(one, note), version: (one.version ?? 0) + 1, versionNonce: newNonce() }
          : one,
      );
      return { ...content, scene: next, plainText: wordsOnScene(readElements(next)) };
    }
    default:
      return content;
  }
}

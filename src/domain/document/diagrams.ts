import type { Id } from '../entities/common';
import type { JsonValue } from '../entities/drawing';
import type { DocBlock } from '../entities/document';
import { drawingBlock, DRAWING_BLOCK } from './drawings';
import { inlineToText } from './inline-text';
import { inlineContent } from './plain-text';

/**
 * Several drawings about the same thing, from the overview to the details, and what its boxes are about. It is a block of the text that contains its layers, which
 * are blocks with a drawing, and its notes, which have blocks of their own. So whatever is done with a text, such as copying, finding or bringing back an earlier
 * version, is done with its diagrams. Why: docs/decisions/0022-wiki-and-diagrams.md
 */
export const DIAGRAM_BLOCK = 'diagram';
/** What a box in a layer is about: a title with a text below it. The box has `noteLink` of its key as its link. */
export const BOX_NOTE_BLOCK = 'boxNote';

export interface DiagramLayer {
  blockId: Id;
  name: string;
  drawingId: Id;
  /** How wide its picture is in the text. Unset for the natural size of the drawing. */
  width?: number | undefined;
}

export interface BoxNote {
  blockId: Id;
  /** What boxes refer to. It only means something within its diagram, so a copy of the diagram has the same ones. */
  key: string;
  title: string;
  blocks: readonly DocBlock[];
}

export interface Diagram {
  id: Id;
  name: string;
  layers: readonly DiagramLayer[];
  notes: readonly BoxNote[];
}

const NOTE_LINK = /^\/notes\/([\w-]+)$/;
export const noteLink = (key: string): string => `/notes/${key}`;
/** Which note of the same diagram the link of a box leads to. */
export const noteOfLink = (link: string): string | null => NOTE_LINK.exec(link)?.[1] ?? null;

const titleOf = (block: DocBlock): string => inlineToText(inlineContent(block)).trim();

export const readDiagram = ({ id, props, children }: DocBlock): Diagram => ({
  id,
  name: String(props.name ?? ''),
  layers: children.flatMap((child) =>
    child.type === DRAWING_BLOCK
      ? [
          {
            blockId: child.id,
            name: String(child.props.caption ?? ''),
            drawingId: String(child.props.drawingId ?? ''),
            ...(typeof child.props.width === 'number' && { width: child.props.width }),
          },
        ]
      : [],
  ),
  notes: children.flatMap((child) =>
    child.type === BOX_NOTE_BLOCK
      ? [
          {
            blockId: child.id,
            key: String(child.props.key ?? ''),
            title: titleOf(child),
            blocks: child.children,
          },
        ]
      : [],
  ),
});

/** The diagrams of a text, in their order, also those within other blocks and in the notes of others. */
export const diagramsIn = (blocks: readonly DocBlock[]): Diagram[] =>
  blocks.flatMap((block) => [
    ...(block.type === DIAGRAM_BLOCK ? [readDiagram(block)] : []),
    ...diagramsIn(block.children),
  ]);

/** Only those that somebody sees who reads the text. */
export const visibleDiagrams = (blocks: readonly DocBlock[]): Diagram[] =>
  blocks.flatMap((block) =>
    block.type === DIAGRAM_BLOCK ? [readDiagram(block)] : visibleDiagrams(block.children),
  );

/** Where in a diagram a block is, for somebody who looks for it. */
export function placeInDiagram(
  blocks: readonly DocBlock[],
  blockId: Id,
): { diagram: Diagram; layer?: DiagramLayer; note?: BoxNote } | null {
  const has = (block: DocBlock): boolean => block.id === blockId || block.children.some(has);
  for (const block of blocks) {
    if (block.type !== DIAGRAM_BLOCK) {
      const found = placeInDiagram(block.children, blockId);
      if (found) return found;
      continue;
    }
    if (!has(block)) continue;
    const diagram = readDiagram(block);
    const child = block.children.find(has);
    const layer = diagram.layers.find((one) => one.blockId === child?.id);
    const note = diagram.notes.find((one) => one.blockId === child?.id);
    // A note can have a diagram of its own.
    const inner = note && placeInDiagram(note.blocks, blockId);
    return inner ?? { diagram, ...(layer && { layer }), ...(note && { note }) };
  }
  return null;
}

/** A diagram with one layer. */
export const createDiagramBlock = (name: string, drawingId: Id): DocBlock => ({
  id: crypto.randomUUID(),
  type: DIAGRAM_BLOCK,
  props: { name },
  children: [drawingBlock(drawingId, 'Overview')],
});

const createNoteBlock = ({ key, title, blocks }: Omit<BoxNote, 'blockId'>): DocBlock => ({
  id: crypto.randomUUID(),
  type: BOX_NOTE_BLOCK,
  props: { key },
  content: words(title),
  children: [...blocks],
});

const words = (text: string): NonNullable<DocBlock['content']> =>
  text ? [{ type: 'text', text, styles: {} }] : [];

/** The text with another version of one block. What does not change stays the same object, so the same text says that nothing was changed. */
function changeBlock(
  blocks: readonly DocBlock[],
  id: Id,
  change: (block: DocBlock) => DocBlock,
): readonly DocBlock[] {
  let isChanged = false;
  const next = blocks.map((block) => {
    const children = changeBlock(block.children, id, change);
    const same = children === block.children ? block : { ...block, children: [...children] };
    const result = block.id === id ? change(same) : same;
    isChanged ||= result !== block;
    return result;
  });
  return isChanged ? next : blocks;
}

const changeChildren = (
  blocks: readonly DocBlock[],
  id: Id,
  change: (children: readonly DocBlock[]) => readonly DocBlock[],
): readonly DocBlock[] =>
  changeBlock(blocks, id, (block) => {
    const children = change(block.children);
    return children === block.children ? block : { ...block, children: [...children] };
  });

export const renameDiagram = (blocks: readonly DocBlock[], id: Id, name: string) =>
  changeBlock(blocks, id, (block) =>
    block.props.name === name ? block : { ...block, props: { ...block.props, name } },
  );

/** Behind another layer, or behind all. */
export function addLayer(
  blocks: readonly DocBlock[],
  diagramId: Id,
  {
    name,
    drawingId,
    width,
    behindId,
  }: Omit<DiagramLayer, 'blockId'> & { behindId?: Id | undefined },
): { blocks: readonly DocBlock[]; blockId: Id } {
  const plain = drawingBlock(drawingId, name);
  const layer = width ? { ...plain, props: { ...plain.props, width } } : plain;
  const next = changeChildren(blocks, diagramId, (children) => {
    const behind = children.findLastIndex(({ id, type }) =>
      behindId ? id === behindId : type === DRAWING_BLOCK,
    );
    return children.toSpliced(behind + 1, 0, layer);
  });
  return { blocks: next, blockId: layer.id };
}

export const renameLayer = (blocks: readonly DocBlock[], blockId: Id, name: string) =>
  changeBlock(blocks, blockId, (block) =>
    block.props.caption === name ? block : { ...block, props: { ...block.props, caption: name } },
  );

/** Without a width, its picture has its natural size again. */
export const resizeLayer = (
  blocks: readonly DocBlock[],
  blockId: Id,
  width: number | undefined,
): readonly DocBlock[] =>
  changeBlock(blocks, blockId, (block) => {
    if (block.props.width === width) return block;
    const { width: _, ...props } = block.props;
    return { ...block, props: width ? { ...props, width } : props };
  });

/** To the left (negative) or right. */
export const moveLayer = (blocks: readonly DocBlock[], diagramId: Id, blockId: Id, by: -1 | 1) =>
  changeChildren(blocks, diagramId, (children) => {
    const layers = children.filter(({ type }) => type === DRAWING_BLOCK);
    const from = layers.findIndex(({ id }) => id === blockId);
    const other = layers[from + by];
    if (from < 0 || !other) return children;
    const [a, b] = [children.indexOf(layers[from]!), children.indexOf(other)];
    return children.with(a, other).with(b, layers[from]!);
  });

/** A diagram always has a layer, so the last one stays. */
export const removeLayer = (blocks: readonly DocBlock[], diagramId: Id, blockId: Id) =>
  changeChildren(blocks, diagramId, (children) =>
    children.filter(({ type }) => type === DRAWING_BLOCK).length > 1 &&
    children.some(({ id }) => id === blockId)
      ? children.filter(({ id }) => id !== blockId)
      : children,
  );

export const addBoxNotes = (
  blocks: readonly DocBlock[],
  diagramId: Id,
  notes: readonly Omit<BoxNote, 'blockId'>[],
) =>
  changeChildren(blocks, diagramId, (children) =>
    notes.length > 0 ? [...children, ...notes.map(createNoteBlock)] : children,
  );

export const renameBoxNote = (blocks: readonly DocBlock[], blockId: Id, title: string) =>
  changeBlock(blocks, blockId, (block) =>
    titleOf(block) === title ? block : { ...block, content: words(title) },
  );

/** What is written in a note. */
export const writeBoxNote = (blocks: readonly DocBlock[], blockId: Id, text: readonly DocBlock[]) =>
  changeChildren(blocks, blockId, () => text);

/** Takes a block out of the text: a note, or a whole diagram. */
export function removeBlock(blocks: readonly DocBlock[], id: Id): readonly DocBlock[] {
  if (blocks.some((block) => block.id === id)) return blocks.filter((block) => block.id !== id);
  let isChanged = false;
  const next = blocks.map((block) => {
    const children = removeBlock(block.children, id);
    if (children === block.children) return block;
    isChanged = true;
    return { ...block, children: [...children] };
  });
  return isChanged ? next : blocks;
}

/** What was drawn, with other links behind its boxes; null takes one away. Everything else stays as it is. */
export function withSceneLinks(
  scene: JsonValue,
  relink: (href: string) => string | null,
): JsonValue {
  if (Array.isArray(scene)) return scene.map((part: JsonValue) => withSceneLinks(part, relink));
  if (scene === null || typeof scene !== 'object') return scene;
  return Object.fromEntries(
    Object.entries(scene).map(([name, value]) =>
      name === 'link' && typeof value === 'string'
        ? [name, relink(value)]
        : [name, withSceneLinks(value as JsonValue, relink)],
    ),
  );
}

/** The names of copies and new parts: “Layer 2” when there is a “Layer” already. */
export function freeName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name;
  const base = name.replace(/ \d+$/, '');
  let number = 2;
  while (taken.includes(`${base} ${number}`)) number++;
  return `${base} ${number}`;
}

/**
 * Whether a diagram, or a layer or note of one, that was there is gone. A text is long, so nobody would notice from its size that much of it was deleted, and what was written a
 * moment ago may be in no earlier version yet.
 */
export function losesDiagrams(before: readonly DocBlock[], after: readonly DocBlock[]): boolean {
  const idsIn = (blocks: readonly DocBlock[]): Id[] =>
    blocks.flatMap(({ id, type, children }) => [
      ...(type === DIAGRAM_BLOCK ? [id, ...children.map((part) => part.id)] : []),
      ...idsIn(children),
    ]);
  const had = idsIn(before);
  if (had.length === 0) return false;
  const has = new Set(idsIn(after));
  return had.some((id) => !has.has(id));
}

import {
  BOX_NOTE_BLOCK,
  DIAGRAM_BLOCK,
  DRAWING_BLOCK,
  isSameContent,
  readDiagram,
  replaceWithMarkdown,
  blocksToMarkdown,
  documentToPlainText,
  type DocBlock,
} from '@/domain';
import { ApiError } from '../http/errors';

const refuse = (problem: string): never => {
  throw new ApiError('forbidden', `Nothing was changed: ${problem}`);
};

function diagramsOf(blocks: readonly DocBlock[], found = new Map<string, DocBlock>()) {
  for (const block of blocks) {
    if (block.type === DIAGRAM_BLOCK) found.set(block.id, block);
    diagramsOf(block.children, found);
  }
  return found;
}

/**
 * Only the user draws (docs/decisions/0017-only-the-user-draws.md), and the boxes in a layer refer to the notes of their diagram. So a program can change every word
 * of a diagram, or take all of it out of the text, but not what it consists of.
 */
export function requireDiagramsKept(before: readonly DocBlock[], after: readonly DocBlock[]): void {
  const had = diagramsOf(before);
  const layers = new Set<string>();
  const isLayer = ({ id }: DocBlock) => layers.has(id);
  const visit = (block: DocBlock, parent?: DocBlock) => {
    const isInDiagram = parent?.type === DIAGRAM_BLOCK;
    if (isInDiagram && block.type === DRAWING_BLOCK) layers.add(block.id);
    if (block.type === BOX_NOTE_BLOCK && !isInDiagram) {
      refuse(`the note "${block.id}" belongs to a box of a diagram, so it can only be in there`);
    }
    if (isInDiagram && block.type !== DRAWING_BLOCK && block.type !== BOX_NOTE_BLOCK) {
      refuse(
        `the diagram "${parent.id}" can only have layers and notes. Text belongs into one of its notes, or before or after the diagram`,
      );
    }
    if (parent?.type === DRAWING_BLOCK && isLayer(parent)) {
      refuse(`nothing can be below the layer "${parent.id}", because nobody would see it`);
    }
    if (block.type === DIAGRAM_BLOCK) {
      const original = had.get(block.id);
      if (!original) refuse('only the user can add a diagram, because he draws himself');
      else requireSameParts(original, block);
    }
    block.children.forEach((child) => visit(child, block));
  };
  after.forEach((block) => visit(block));
}

function requireSameParts(before: DocBlock, after: DocBlock): void {
  const [had, has] = [readDiagram(before), readDiagram(after)];
  const layersOf = ({ layers }: typeof had) => layers.map((it) => [it.blockId, it.drawingId]);
  if (!isSameContent(layersOf(had), layersOf(has))) {
    refuse(
      `the diagram "${before.id}" has to keep its layers in their order, each with its drawing. Only the user adds, moves and removes them. Their names ("caption") can be changed`,
    );
  }
  const notesOf = ({ notes }: typeof had) =>
    notes.map((it) => `${it.blockId} ${it.key}`).toSorted();
  if (!isSameContent(notesOf(had), notesOf(has))) {
    refuse(
      `the diagram "${before.id}" has to keep its notes, each with its "key", because the boxes in its drawings refer to them. Their titles and texts can be changed`,
    );
  }
}

/**
 * Markdown knows no notes and diagrams. For a note, its first line is the title and the rest its text; without a rest, the text stays. For a diagram, it is the name.
 * Null for all other blocks.
 */
export function withMarkdownInside(
  block: DocBlock,
  written: readonly DocBlock[],
  idPrefix: string,
): { block: DocBlock; endangered: DocBlock[] } | null {
  const [first, ...others] = written;
  if (!first) return null;
  if (block.type === DIAGRAM_BLOCK) {
    if (others.length > 0) refuse('a diagram has only a name. Send one line of text for it');
    const name = documentToPlainText([{ ...first, children: [] }]).trim();
    return { block: { ...block, props: { ...block.props, name } }, endangered: [] };
  }
  if (block.type !== BOX_NOTE_BLOCK) return null;
  const text = [...first.children, ...others];
  const content = Array.isArray(first.content) ? first.content : [];
  if (text.length === 0) return { block: { ...block, content }, endangered: [] };
  const inside = replaceWithMarkdown(block.children, blocksToMarkdown(text), idPrefix);
  return {
    block: { ...block, content, children: inside.blocks },
    endangered: inside.endangered,
  };
}

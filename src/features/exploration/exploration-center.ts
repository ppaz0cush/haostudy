import { MAX_LINES, type Concept, type Id, type Question } from '@/domain';
import type { Box, ConceptNode } from '@/features/graph-canvas';

/** What an exploration starts from: a concept, or a question together with its concepts. */
export interface ExplorationCenter {
  type: 'concept' | 'question';
  id: Id;
  title: string;
  topicIds: readonly Id[];
  /** The concepts a question is about. */
  attachedIds?: readonly Id[];
  size?: Pick<Box, 'width' | 'height'>;
}

export const conceptCenter = ({ id, title, topicIds }: Concept): ExplorationCenter => ({
  type: 'concept',
  id,
  title,
  topicIds,
});

const QUESTION_WIDTH = 264;
const CHARACTERS_PER_LINE = 31;

export function questionCenter({ id, title, topicIds, conceptIds }: Question): ExplorationCenter {
  const wrapped = title
    .split('\n')
    .map(({ length }) => Math.ceil(length / CHARACTERS_PER_LINE) || 1);
  const lines = Math.min(
    MAX_LINES,
    wrapped.reduce((sum, count) => sum + count),
  );
  const size = { width: QUESTION_WIDTH, height: 26 + lines * 17 };
  return { type: 'question', id, title, topicIds, attachedIds: conceptIds, size };
}

export const questionNode = ({ id, title }: ExplorationCenter, box: Box): ConceptNode => ({
  id,
  type: 'concept',
  position: { x: box.x, y: box.y },
  width: box.width,
  height: box.height,
  connectable: false,
  data: {
    conceptId: id,
    isQuestion: true,
    title,
    color: 'gray',
    shape: 'rounded',
    hasDocument: false,
    dimmed: false,
    isFocus: true,
    suggested: false,
    more: null,
  },
});

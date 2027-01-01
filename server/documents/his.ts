import { DRAWING_BLOCK, type DocBlock } from '@/domain';
import { ApiError } from '../http/errors';
import { blocksById } from './blocks';

const QUESTION_BLOCK = 'question';

const namedIn = (blocks: readonly DocBlock[], type: string, property: string): Set<string> =>
  new Set(
    [...blocksById(blocks).values()].flatMap((block) =>
      block.type === type ? [String(block.props[property] ?? '')] : [],
    ),
  );

const firstOnlyIn = (some: ReadonlySet<string>, others: ReadonlySet<string>): string | undefined =>
  [...some].find((one) => !others.has(one));

/**
 * What a program must not do to a page: put a drawing on it or take one away, because only the user draws, and add the block of a question, because that makes a line as well
 * (docs/decisions/0017-only-the-user-draws.md).
 */
export function requireHisUntouched(before: readonly DocBlock[], after: readonly DocBlock[]): void {
  const drawings = [before, after].map((blocks) => namedIn(blocks, DRAWING_BLOCK, 'drawingId'));
  const gone = firstOnlyIn(drawings[0]!, drawings[1]!);
  if (gone !== undefined) {
    throw new ApiError(
      'refused',
      `Nothing was changed: the drawing "${gone}" would disappear from the page, and only the user takes one away. Keep its block: ![](drawing:${gone})`,
    );
  }
  if (firstOnlyIn(drawings[1]!, drawings[0]!) !== undefined) {
    throw new ApiError(
      'refused',
      'Nothing was changed: only the user draws and puts a drawing on a page, because arranging shapes takes more computing than the free plan of this server has. Tell him what he could draw there, or offer him a diagram in Mermaid: a ```mermaid block in the text',
    );
  }
  const questions = [before, after].map((blocks) => namedIn(blocks, QUESTION_BLOCK, 'href'));
  if (firstOnlyIn(questions[1]!, questions[0]!) !== undefined) {
    throw new ApiError(
      'refused',
      'Nothing was changed: the block of a question also makes a line from the question to this page, and only the user makes lines. Instead, make a concept of the type "question", link to it from the text if that helps, [words](/concepts/<id>), and tell the user that he can join both with a line',
    );
  }
}

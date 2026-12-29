import {
  createFrame,
  DEFAULT_FRAME_SIZE,
  deleteFrames,
  frameAround,
  findFreeSpots,
  FRAME_PADDING,
  FRAME_TITLE_HEIGHT,
  putInFrame,
  updateBoardNodes,
  updateFrames,
  withTitle,
  type BoardFrame,
  type Id,
} from '@/domain';
import { isBetween } from '../connections/connections';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { editRecord, type Editor } from '../shared/edit';
import { all, select, withIds } from '../shared/selection';
import type { RecordStep } from '../shared/steps';
import { differing, type WorkingCopy } from '../shared/working-copy';
import { contentsOf, nodeOf, requireFrame, requireGraph } from './on-board';
import { arrangeByLinks } from './placement';
import { toFrame, type FrameChange, type FramesAnswer, type NewFrame } from './schema';

const answerWith = (copy: WorkingCopy, boardId: Id, ids: readonly Id[]): FramesAnswer => ({
  boardId,
  version: copy.found('boards', boardId).version,
  frames: ids.map((id) => toFrame(copy.get('boardFrames', id)!, copy.list('boardNodes'))),
});

const loadFor = (boardId: Id, frames: readonly { conceptIds?: readonly Id[] | undefined }[]) => {
  const conceptIds = frames.flatMap((frame) => frame.conceptIds ?? []);
  return [
    ...contentsOf([boardId]),
    withIds('concepts', conceptIds),
    select('relationships', isBetween(conceptIds)),
    all('relationshipTypes'),
  ];
};

export const newFrames = (
  boardId: Id,
  frames: readonly NewFrame[],
): RecordStep<'boards', FramesAnswer> => ({
  table: 'boards',
  id: boardId,
  load: loadFor(boardId, frames),
  change: (copy) => {
    if (frames.length > 0) requireGraph(copy, boardId);
    return answerWith(
      copy,
      boardId,
      frames.map((frame) => draw(copy, boardId, frame).id),
    );
  },
});

/** Without a place, the frame is drawn around its concepts, or they are gathered in it below everything else. */
export function draw(copy: WorkingCopy, boardId: Id, sent: NewFrame): BoardFrame {
  const { title, color = 'gray', conceptIds = [], x, y } = sent;
  const { width = DEFAULT_FRAME_SIZE.width, height = DEFAULT_FRAME_SIZE.height } = sent;
  const members = conceptIds.map((conceptId) => nodeOf(copy, boardId, conceptId));
  const nodeIds = members.map(({ id }) => id);
  const create = (box: Pick<BoardFrame, 'x' | 'y' | 'width' | 'height'>, joining: Id[] = []) =>
    createFrame(copy, boardId, { title, color, ...box }, joining)!;
  if (x !== undefined && y !== undefined) {
    const frame = create({ x, y, width, height });
    putInFrame(copy, boardId, frame.id, nodeIds);
    return frame;
  }

  const others = [
    ...copy.list('boardNodes').filter(({ id }) => !nodeIds.includes(id)),
    ...copy.list('boardFrames').map(withTitle),
  ];
  const [below = { x: 0, y: 0 }] = findFreeSpots(others, 1);
  const free = { x: below.x, y: below.y + FRAME_TITLE_HEIGHT };
  if (members.length === 0) return create({ ...free, width, height });

  const around = frameAround(members);
  if (!others.some((other) => overlaps(withTitle(around), other))) return create(around, nodeIds);

  const places = arrangeByLinks(
    copy,
    members.map(({ conceptId, ...size }) => ({ ...size, id: conceptId })),
  ).map((place) => ({
    ...place,
    x: free.x + FRAME_PADDING + place.x,
    y: free.y + FRAME_PADDING + place.y,
  }));
  const frame = create(frameAround(places));
  updateBoardNodes(
    copy,
    boardId,
    places.map((place, index) => ({
      id: nodeIds[index]!,
      x: place.x,
      y: place.y,
      frameId: frame.id,
    })),
  );
  return frame;
}

type Box = Pick<BoardFrame, 'x' | 'y' | 'width' | 'height'>;
const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const addFrames = (
  editor: Editor,
  boardId: Id,
  frames: readonly NewFrame[],
): Promise<FramesAnswer> => editRecord(editor, newFrames(boardId, frames));

export const frameChanges = (
  boardId: Id,
  changes: readonly FrameChange[],
): RecordStep<'boards', FramesAnswer> => ({
  table: 'boards',
  id: boardId,
  load: loadFor(boardId, changes),
  change: (copy) => {
    for (const { id, conceptIds = [], ...look } of changes) {
      const patch = differing(requireFrame(copy, boardId, id), look);
      if (patch) updateFrames(copy, boardId, [{ ...patch, id }]);
      putInFrame(
        copy,
        boardId,
        id,
        conceptIds.map((conceptId) => nodeOf(copy, boardId, conceptId).id),
      );
    }
    return answerWith(
      copy,
      boardId,
      changes.map(({ id }) => id),
    );
  },
});

export const changeFrames = (
  editor: Editor,
  boardId: Id,
  changes: readonly FrameChange[],
): Promise<FramesAnswer> => editRecord(editor, frameChanges(boardId, changes));

export const removalOfFrames = (boardId: Id, ids: readonly Id[]): Removal => ({
  load: contentsOf([boardId]),
  change: (copy) =>
    deleteFrames(
      copy,
      boardId,
      ids.map((id) => requireFrame(copy, boardId, id).id),
    ),
});

export const removeFrame = (editor: Editor, boardId: Id, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'boards', boardId, removalOfFrames(boardId, [id]));

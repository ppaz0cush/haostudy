import type { BoardFrame, BoardNode } from '../entities/board';
import type { Id } from '../entities/common';
import { FRAME_PADDING, FRAME_TITLE_HEIGHT, frameAround } from './frames';

type Point = Pick<BoardNode, 'x' | 'y'>;
type Frame = Pick<BoardFrame, 'id' | 'x' | 'y' | 'width' | 'height'>;
type Places = ReadonlyMap<string, Point>;

interface Box {
  id: string;
  width: number;
  height: number;
}

interface Member extends Box, Point {
  /** The frame that it is in. */
  frameId: Id | null;
}

interface Link {
  source: string;
  target: string;
}

/** What one layout arranges. */
interface Part<L> {
  boxes: Box[];
  links: L[];
}

export interface Arrangement {
  nodes: (Point & { id: Id; frameId: Id | null })[];
  frames: Frame[];
}

/**
 * Arranges a board with frames: first what is in each of them, then the frames and everything else as if each frame was one
 * large node. Which layout does it is up to the caller, and one of them loads its code first. So this is done in three steps:
 *
 * 1. lay out every part of `inside`
 * 2. lay out what `outside` makes of the results
 * 3. `arranged` puts both together. The top left corner of the board stays where it was.
 */
export function planArrangement<L extends Link>(
  nodes: readonly Member[],
  frames: readonly Frame[],
  links: readonly L[],
) {
  const frameIds = new Map(nodes.map(({ id, frameId }) => [id, frameId]));
  const groups = frames
    .map((frame) => ({ frame, members: nodes.filter(({ frameId }) => frameId === frame.id) }))
    .filter(({ members }) => members.length > 0);
  const inside = groups.map(({ frame, members }): Part<L> => {
    const isMember = (id: string) => frameIds.get(id) === frame.id;
    return {
      boxes: members.map(({ id, width, height }) => ({ id, width, height })),
      links: links.filter(({ source, target }) => isMember(source) && isMember(target)),
    };
  });

  /** Each frame around what is in it, which begins at 0, 0. */
  const fit = (insides: readonly Places[]): ReadonlyMap<Id, Frame> =>
    new Map(
      frames.map((frame): [Id, Frame] => {
        const index = groups.findIndex((group) => group.frame === frame);
        if (index === -1) return [frame.id, frame];
        const boxes = groups[index]!.members.map((node) => ({
          ...node,
          ...insides[index]!.get(node.id)!,
        }));
        return [frame.id, { id: frame.id, ...frameAround(boxes) }];
      }),
    );

  return {
    inside,
    outside(insides: readonly Places[]): Part<L> {
      const endOf = (id: string) => frameIds.get(id) ?? id;
      const between = new Map<string, L>();
      for (const link of links) {
        const [source, target] = [endOf(link.source), endOf(link.target)];
        const key = `${source} ${target}`;
        if (source !== target && !between.has(key)) between.set(key, { ...link, source, target });
      }
      return {
        boxes: [
          ...[...fit(insides).values()].map(({ id, width, height }) => ({
            id,
            width,
            height: height + FRAME_TITLE_HEIGHT,
          })),
          ...nodes
            .filter(({ frameId }) => frameId === null)
            .map(({ id, width, height }) => ({ id, width, height })),
        ],
        links: [...between.values()],
      };
    },
    arranged(insides: readonly Places[], outside: Places): Arrangement {
      const fitted = fit(insides);
      const shift = shiftBetween(
        [...frames.map(({ x, y }) => ({ x, y: y - FRAME_TITLE_HEIGHT })), ...looseOf(nodes)],
        [...outside.values()],
      );
      const placed = new Map(
        frames.map(({ id }): [Id, Frame] => {
          const { x, y } = outside.get(id)!;
          const { width, height } = fitted.get(id)!;
          return [
            id,
            {
              id,
              x: Math.round(x + shift.x),
              y: Math.round(y + shift.y + FRAME_TITLE_HEIGHT),
              width: Math.round(width),
              height: Math.round(height),
            },
          ];
        }),
      );
      const inFrames = groups.flatMap(({ frame, members }, index) => {
        const places = insides[index]!;
        const from = cornerOf([...places.values()]);
        const { x, y } = placed.get(frame.id)!;
        return members.map(({ id }) => {
          const place = places.get(id)!;
          return {
            id,
            frameId: frame.id,
            x: Math.round(x + FRAME_PADDING + place.x - from.x),
            y: Math.round(y + FRAME_PADDING + place.y - from.y),
          };
        });
      });
      const loose = looseOf(nodes).map(({ id }) => {
        const { x, y } = outside.get(id)!;
        return { id, frameId: null, x: Math.round(x + shift.x), y: Math.round(y + shift.y) };
      });
      return { nodes: [...inFrames, ...loose], frames: [...placed.values()] };
    },
  };
}

const looseOf = (nodes: readonly Member[]) => nodes.filter(({ frameId }) => frameId === null);

const cornerOf = (points: readonly Point[]): Point => ({
  x: Math.min(...points.map(({ x }) => x)),
  y: Math.min(...points.map(({ y }) => y)),
});

/** How far the new places have to move so that they begin where the old ones did. */
export function shiftBetween(before: readonly Point[], after: readonly Point[]): Point {
  const [from, to] = [cornerOf(after), cornerOf(before)];
  return { x: to.x - from.x, y: to.y - from.y };
}

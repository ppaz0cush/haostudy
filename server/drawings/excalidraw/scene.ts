import { EMPTY_DRAWING, type DrawingContent } from '@/domain';
import { ApiError } from '../../http/errors';

/** An element as Excalidraw stores it, as far as the server looks at it. */
export interface Element {
  id: string;
  type: string;
  x: number;
  /** Grows downwards. */
  y: number;
  width: number;
  height: number;
  angle: number;
  strokeColor: string;
  backgroundColor: string;
  strokeStyle: string;
  opacity: number;
  groupIds: readonly string[];
  frameId: string | null;
  boundElements: readonly { id: string; type: 'arrow' | 'text' }[] | null;
  link: string | null;
  locked: boolean;

  /** Of a frame. */
  name?: string | null;

  /** Of words, without the line breaks that Excalidraw makes. */
  originalText?: string;
  /** The shape or arrow that they belong to. */
  containerId?: string | null;

  /** Of arrows and lines, counted from `x` and `y`. */
  points?: readonly (readonly [x: number, y: number])[];
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
}

/** The elements of a drawing by their ids, those further back first. */
export function readElements({ format, scene }: DrawingContent): ReadonlyMap<string, Element> {
  if (format !== EMPTY_DRAWING.format) {
    throw new ApiError(
      'refused',
      `This drawing was made with “${format}”, whose elements HaoStudy does not know here. Only its text can be read`,
    );
  }
  const { elements = [] } = (scene ?? {}) as unknown as { elements?: Element[] };
  return new Map(elements.map((element) => [element.id, element]));
}

import type { DrawingContent, JsonValue } from '@/domain';
import { ApiError } from '../../http/errors';

/** The height grows downwards. */
export type Point = readonly [x: number, y: number];

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How one end of an arrow holds on to a shape. */
export interface Binding {
  elementId: string;
  /** Where the arrow aims at: 0 is the middle, 1 and -1 are corners. */
  focus: number;
  /** How far away from the outline it ends. */
  gap: number;
  /** Only for arrows with right angles: the place on the shape, 0 to 1 in both directions. */
  fixedPoint?: Point | null;
}

/** An element as Excalidraw stores it, as far as the server looks at it. The rest stays as it is. */
export interface Element extends Area {
  id: string;
  type: string;
  angle: number;
  strokeColor: string;
  backgroundColor: string;
  fillStyle: string;
  strokeWidth: number;
  strokeStyle: string;
  opacity: number;
  groupIds: readonly string[];
  frameId: string | null;
  roundness: { type: number } | null;
  version: number;
  versionNonce: number;
  updated: number;
  boundElements: readonly { id: string; type: 'arrow' | 'text' }[] | null;
  link: string | null;
  locked: boolean;
  seed: number;
  roughness: number;
  isDeleted: boolean;

  /** Of a frame. */
  name?: string | null;
  /** Of an image. */
  fileId?: string | null;

  /** Of words: with the line breaks that Excalidraw makes, and without them. */
  text?: string;
  originalText?: string;
  fontSize?: number;
  fontFamily?: number;
  lineHeight?: number;
  textAlign?: string;
  verticalAlign?: string;
  containerId?: string | null;
  autoResize?: boolean;

  /** Of arrows and lines, counted from `x` and `y`. */
  points?: readonly Point[];
  startBinding?: Binding | null;
  endBinding?: Binding | null;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
  /** Has right angles. The user can have moved some parts of it, which then stay where they are. */
  elbowed?: boolean;
  lastCommittedPoint?: null;
  fixedSegments?: null;
  startIsSpecial?: null;
  endIsSpecial?: null;
}

export const middleOf = ({ x, y, width, height }: Area): Point => [x + width / 2, y + height / 2];

/** The area that contains all of these. */
export function around(areas: readonly Area[]): Area {
  const x = Math.min(...areas.map((area) => area.x));
  const y = Math.min(...areas.map((area) => area.y));
  return {
    x,
    y,
    width: Math.max(...areas.map((area) => area.x + area.width)) - x,
    height: Math.max(...areas.map((area) => area.y + area.height)) - y,
  };
}

const isEqual = (one: unknown, other: unknown): boolean =>
  one === other ||
  (typeof one === 'object' &&
    typeof other === 'object' &&
    JSON.stringify(one) === JSON.stringify(other));

/** Excalidraw notices by it that an element is another one than before. */
export const newNonce = (): number => Math.floor(Math.random() * 2 ** 31);

export const EMPTY_DRAWING: DrawingContent = {
  format: 'excalidraw',
  formatVersion: 0,
  scene: null,
  files: {},
  plainText: '',
};

/** What Excalidraw stores around the elements. */
const EMPTY_SCENE = {
  type: 'excalidraw',
  version: 2,
  source: 'haostudy',
  elements: [],
  appState: {
    gridSize: 20,
    gridStep: 5,
    gridModeEnabled: false,
    viewBackgroundColor: '#ffffff',
  },
  files: {},
};

/** The elements of a drawing while it is being changed. One that is not changed is stored exactly as before. */
export class Scene {
  readonly #content: DrawingContent;
  /** As they were before the change. */
  readonly #stored: ReadonlyMap<string, Element>;
  readonly #elements: Map<string, Element>;

  constructor(content: DrawingContent) {
    if (content.format !== EMPTY_DRAWING.format) {
      throw new ApiError(
        'refused',
        `This drawing was made with “${content.format}”, whose elements HaoStudy does not know here. Only its text can be read`,
      );
    }
    this.#content = content;
    const { elements } = (content.scene ?? EMPTY_SCENE) as unknown as { elements: Element[] };
    this.#stored = new Map(elements.map((element) => [element.id, element]));
    this.#elements = new Map(this.#stored);
  }

  #isChanged = (element: Element): boolean => this.#stored.get(element.id) !== element;

  get = (id: string): Element | undefined => this.#elements.get(id);

  list = (): Element[] => [...this.#elements.values()];

  /** Whether it is new, or has another place or size than before the change. */
  isMoved = (id: string): boolean => {
    const [before, now] = [this.#stored.get(id), this.get(id)];
    return (['x', 'y', 'width', 'height'] as const).some(
      (field) => before?.[field] !== now?.[field],
    );
  };

  /** The words in a shape or on an arrow. */
  wordsOf(id: string): Element | undefined {
    const bound = this.get(id)?.boundElements?.find(({ type }) => type === 'text');
    return bound && this.get(bound.id);
  }

  /** Puts it above all others. */
  add(element: Element): void {
    this.#elements.delete(element.id);
    this.#elements.set(element.id, element);
  }

  change(id: string, patch: Partial<Element>): void {
    const element = this.get(id);
    if (!element) return;
    const isSame = (Object.keys(patch) as (keyof Element)[]).every((field) =>
      isEqual(element[field], patch[field]),
    );
    if (isSame) return;
    if (this.#isChanged(element)) {
      Object.assign(element, patch);
      return;
    }
    this.#elements.set(id, {
      ...element,
      ...patch,
      version: element.version + 1,
      versionNonce: newNonce(),
      updated: Date.now(),
    });
  }

  remove(id: string): void {
    this.#elements.delete(id);
  }

  toContent(): DrawingContent {
    const { scene, files } = this.#content;
    const elements = this.list();
    const isSame = elements.length === this.#stored.size && !elements.some(this.#isChanged);
    if (isSame) return this.#content;
    const shown = new Set(elements.map(({ fileId }) => fileId));
    return {
      format: 'excalidraw',
      formatVersion: scene === null ? EMPTY_SCENE.version : this.#content.formatVersion,
      scene:
        elements.length === 0
          ? null
          : ({ ...((scene ?? EMPTY_SCENE) as object), elements } as unknown as JsonValue),
      files: Object.fromEntries(Object.entries(files).filter(([id]) => shown.has(id))),
      plainText: elements
        .flatMap(({ type, originalText, name }) => (type === 'text' ? originalText : name) || [])
        .join('\n'),
    };
  }
}

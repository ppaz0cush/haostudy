import type { JsonValue } from '../entities/drawing';
import { linesOfWords } from '../words-on-drawing';

/** An element as Excalidraw stores it, as far as anybody looks at it. Whoever changes one keeps everything else in it. */
export interface SceneElement {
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
  /** Where it leads to: the address of a concept, or a website. */
  link: string | null;
  locked: boolean;
  /** Excalidraw counts up with each change, and compares the other one, which is random. */
  version?: number;
  versionNonce?: number;
  /** What others than Excalidraw store with it. It copies this along with the element. Ours is the `note`. */
  customData?: Readonly<Record<string, unknown>> | undefined;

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

const isIn =
  (types: readonly string[]) =>
  ({ type }: Pick<SceneElement, 'type'>): boolean =>
    types.includes(type);
/** They can have words in them. */
export const isSceneShape = isIn(['rectangle', 'ellipse', 'diamond']);
export const isSceneArrow = isIn(['arrow', 'line']);
export const isSceneFrame = isIn(['frame', 'magicframe']);

/** The elements of a drawing by their ids, those further back first. */
export function readElements(scene: JsonValue): ReadonlyMap<string, SceneElement> {
  const { elements = [] } = (scene ?? {}) as unknown as { elements?: SceneElement[] };
  return new Map(elements.map((element) => [element.id, element]));
}

type Elements = ReadonlyMap<string, SceneElement>;

/** Words in a shape or on an arrow are an element of their own, which nobody means by itself. */
export const isInElement = ({ type, containerId }: SceneElement, elements: Elements): boolean =>
  type === 'text' && Boolean(containerId) && elements.has(containerId!);

/** What is written in a shape, on an arrow or as the name of a frame. */
export function wordsOfElement(element: SceneElement, elements: Elements): string {
  if (isSceneFrame(element)) return element.name ?? '';
  const text =
    element.type === 'text'
      ? element
      : elements.get(element.boundElements?.find(({ type }) => type === 'text')?.id ?? '');
  return text?.originalText ?? '';
}

export const noteOfElement = ({ customData }: Pick<SceneElement, 'customData'>): string =>
  typeof customData?.note === 'string' ? customData.note : '';

/** The same element with this note, or without any if it is empty. It is a new object, as everywhere where Excalidraw has to notice a change. */
export function withNote<T extends Pick<SceneElement, 'customData'>>(element: T, note: string): T {
  const { note: _, ...others } = element.customData ?? {};
  const customData = note.trim() ? { ...others, note } : others;
  const { customData: __, ...rest } = element;
  return (Object.keys(customData).length > 0 ? { ...rest, customData } : rest) as T;
}

/** The scene with other elements, and everything else as it was. Null leaves one out. */
export function changeElements(
  scene: JsonValue,
  change: (element: SceneElement) => SceneElement | null,
): JsonValue {
  if (scene === null) return null;
  const elements = [...readElements(scene).values()].flatMap((element) => change(element) ?? []);
  return { ...(scene as object), elements } as unknown as JsonValue;
}

/** All words on it, also those of notes. */
export const wordsOnScene = (elements: Elements): string =>
  linesOfWords(
    [...elements.values()]
      .filter((element) => !isInElement(element, elements))
      .map((element) => ({
        text: wordsOfElement(element, elements),
        note: noteOfElement(element),
      })),
  );

import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { BinaryFiles } from '@excalidraw/excalidraw/types';
import type { TakenShapes } from '../engine';

interface Taken {
  elements: ExcalidrawElement[];
  files: BinaryFiles;
}

/** What is selected, with the words in it and everything in a frame. The canvas stays as it is. */
export function take(
  all: readonly ExcalidrawElement[],
  files: BinaryFiles,
  ids: readonly string[],
): TakenShapes {
  const chosen = new Set(ids);
  for (const { id, frameId } of all) if (frameId && chosen.has(frameId)) chosen.add(id);
  for (const element of all) {
    if (element.type === 'text' && element.containerId && chosen.has(element.containerId)) {
      chosen.add(element.id);
    }
  }
  const elements = structuredClone(
    all.filter(({ id, isDeleted }) => chosen.has(id) && !isDeleted),
  ) as ExcalidrawElement[];
  const taken: Taken = { elements, files: {} };
  for (const element of elements) {
    const file = element.type === 'image' && element.fileId && files[element.fileId];
    if (file) taken.files[file.id] = file;
  }
  return taken;
}

/** The same shapes under other names, so that they can be put beside those they were made of. */
export function asNew(shapes: TakenShapes): Taken {
  const { elements, files } = shapes as Taken;
  const names = new Map<string, string>();
  const rename = (id: string) => {
    const name = names.get(id) ?? crypto.randomUUID();
    names.set(id, name);
    return name;
  };
  const taken = new Set(elements.map(({ id }) => id));
  const within = (id: string | null | undefined) => (id && taken.has(id) ? rename(id) : null);
  const bound = <T extends { elementId: string } | null>(binding: T): T | null =>
    binding && taken.has(binding.elementId)
      ? { ...binding, elementId: rename(binding.elementId) }
      : null;
  const copies = elements.map((element) => ({
    ...element,
    id: rename(element.id),
    index: null,
    seed: Math.floor(Math.random() * 2 ** 31),
    groupIds: element.groupIds.map(rename),
    frameId: within(element.frameId),
    boundElements:
      element.boundElements
        ?.filter(({ id }) => taken.has(id))
        .map((other) => ({ ...other, id: rename(other.id) })) ?? null,
    ...('containerId' in element && { containerId: within(element.containerId) }),
    ...('startBinding' in element && { startBinding: bound(element.startBinding) }),
    ...('endBinding' in element && { endBinding: bound(element.endBinding) }),
  }));
  return { elements: copies as unknown as ExcalidrawElement[], files };
}

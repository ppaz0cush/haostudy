import { serializeAsJSON } from '@excalidraw/excalidraw';
import type {
  ExcalidrawElement,
  FileId,
  NonDeletedExcalidrawElement,
} from '@excalidraw/excalidraw/element/types';
import type { AppState, BinaryFileData, BinaryFiles, DataURL } from '@excalidraw/excalidraw/types';
import { storedLink, type DrawingContent, type JsonValue } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { toDataUrl } from '@/shared/lib/data-url';
import type { DrawingDraft, ReadFile } from '../engine';
import { createCopies } from './copies';

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string;
  }
}

// Without this, fonts would come from a server on the internet. See vite.config.ts.
window.EXCALIDRAW_ASSET_PATH = '/excalidraw/';

/** The parts of Excalidraw's file format that are used here. */
interface StoredScene {
  version: number;
  elements: readonly NonDeletedExcalidrawElement[];
  appState?: Partial<AppState>;
}

export const readScene = ({ scene }: DrawingContent): Pick<StoredScene, 'elements' | 'appState'> =>
  scene === null ? { elements: [] } : (scene as unknown as StoredScene);

/** Files are stored as attachments, so the scene is written without them. */
const write = (elements: readonly ExcalidrawElement[], appState: Partial<AppState>) =>
  JSON.parse(serializeAsJSON(elements, appState, {}, 'local')) as StoredScene;

const copyElements = createCopies((elements: readonly ExcalidrawElement[]) =>
  elements.length === 0
    ? []
    : write(elements, {}).elements.map((element) =>
        element.link ? { ...element, link: storedLink(element.link, SPACE) } : element,
      ),
);

export function toDraft(
  elements: readonly ExcalidrawElement[],
  appState: AppState,
  files: BinaryFiles,
): DrawingDraft {
  const visible = elements.filter((element) => !element.isDeleted);
  const scene: StoredScene = { ...write([], appState), elements: copyElements(visible) };
  const fileIds = visible.flatMap((element) =>
    element.type === 'image' && element.fileId ? [element.fileId] : [],
  );
  return {
    formatVersion: scene.version,
    scene: visible.length === 0 ? null : (scene as unknown as JsonValue),
    plainText: visible
      .flatMap((element) =>
        // A frame has a name, which the server counts as well.
        element.type === 'text' ? element.originalText : ('name' in element && element.name) || [],
      )
      .join('\n'),
    fileIds: [...new Set(fileIds)],
    readFile: (fileId) => {
      const file = files[fileId];
      return file ? toBlob(file) : null;
    },
  };
}

function toBlob({ dataURL, mimeType }: BinaryFileData): Blob {
  const [, data = ''] = dataURL.split(',');
  return new Blob([Uint8Array.from(atob(data), (character) => character.charCodeAt(0))], {
    type: mimeType,
  });
}

export async function loadFile(
  fileId: string,
  attachmentId: string,
  readFile: ReadFile,
): Promise<BinaryFileData> {
  const blob = await readFile(attachmentId);
  return {
    id: fileId as FileId,
    mimeType: blob.type as BinaryFileData['mimeType'],
    dataURL: (await toDataUrl(blob)) as DataURL,
    created: Date.now(),
  };
}

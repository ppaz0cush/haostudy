import { serializeAsJSON } from '@excalidraw/excalidraw';
import type {
  ExcalidrawElement,
  FileId,
  NonDeletedExcalidrawElement,
} from '@excalidraw/excalidraw/element/types';
import type { AppState, BinaryFileData, BinaryFiles, DataURL } from '@excalidraw/excalidraw/types';
import type { DrawingContent, JsonValue } from '@/domain';
import type { DrawingDraft, ReadFile } from '../engine';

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

export function toDraft(
  elements: readonly ExcalidrawElement[],
  appState: AppState,
  files: BinaryFiles,
): DrawingDraft {
  const visible = elements.filter((element) => !element.isDeleted);
  // Files are stored as attachments, so the scene is written without them.
  const scene = JSON.parse(serializeAsJSON(visible, appState, {}, 'local')) as StoredScene;
  const fileIds = visible.flatMap((element) =>
    element.type === 'image' && element.fileId ? [element.fileId] : [],
  );
  return {
    formatVersion: scene.version,
    scene: visible.length === 0 ? null : (scene as unknown as JsonValue),
    plainText: visible
      .flatMap((element) => (element.type === 'text' ? [element.originalText] : []))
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

const toDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result as string));
    reader.addEventListener('error', () => reject(reader.error ?? new Error('Unreadable file')));
    reader.readAsDataURL(blob);
  });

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

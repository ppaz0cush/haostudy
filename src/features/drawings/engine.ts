import type { ComponentType } from 'react';
import type { DrawingContent, Id, JsonValue } from '@/domain';

/** What an engine hands over when something was drawn. */
export interface DrawingDraft {
  formatVersion: number;
  /** Null when nothing is on the canvas. */
  scene: JsonValue;
  plainText: string;
  /** The engine's ids of all files that the scene uses. */
  fileIds: readonly string[];
  /** Null for a file that could not be loaded. It stays part of the drawing. */
  readFile: (fileId: string) => Blob | null;
}

export type ReadFile = (attachmentId: Id) => Promise<Blob>;

export interface DrawingEditorProps {
  /** Read once. Use another `key` to show other content. */
  content: DrawingContent;
  theme: 'light' | 'dark';
  readFile: ReadFile;
  /** Called for every change; `read` is only called when it is time to save. */
  onChange: (read: () => DrawingDraft) => void;
  /** Whether something is not part of the drawing yet. Called after `onChange` when it has arrived. */
  onBusy: (isBusy: boolean) => void;
  onClose: () => void;
}

interface DrawingPicture {
  /** For a light background, and complete: fonts and images are embedded. */
  svg: string;
  width: number;
  height: number;
}

/**
 * Everything the app needs from a drawing library. Only the folder of an engine may import its
 * library, so replacing it means adding a folder and a line in engines.ts.
 */
export interface DrawingEngine {
  Editor: ComponentType<DrawingEditorProps>;
  /** Fails when a file is missing, because the result replaces a picture that may have it. */
  renderPicture: (content: DrawingContent, readFile: ReadFile) => Promise<DrawingPicture>;
}

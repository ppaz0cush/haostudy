export {
  addAttachment,
  createAttachment,
  readAttachment,
  resolveAttachmentUrl,
} from './attachments';
export { createBackup, readBackup } from './backup';
export { canCleanUp, deleteUnusedContent, findUnusedContent, type UnusedContent } from './cleanup';
export {
  createDocument,
  getCachedDocument,
  loadDocument,
  retryDocument,
  saveDocument,
  useDocument,
} from './documents';
export {
  copyDrawing,
  createDrawing,
  deleteDrawingVersion,
  getCachedDrawing,
  hasCurrentPreview,
  reserveDrawing,
  retryDrawing,
  saveDrawing,
  saveDrawingPreview,
  switchDrawingVersion,
  useDrawing,
} from './drawings';
export { isSame } from './merge';
export { useEntities, type EntityState } from './entity-store';
export { createIndexedDbGateway } from './gateway/indexeddb';
export { useSimulation, withSimulation } from './gateway/simulated';
export type { DataGateway, WorkspaceCollections, WorkspaceSnapshot } from './gateway/types';
export * from './indexes';
export { currentSchemaVersion, migrateRecord } from './migrations';
export { persistence, useSaveStatus } from './persistence';
export { findAttachment, readAllContent, readContent } from './read-content';
export { emptySnapshot } from './snapshot';
export {
  APP_SCOPE,
  boardScope,
  redo,
  transact,
  undo,
  undoHandle,
  useHistory,
  useHistoryEpoch,
  type TransactOptions,
  type UndoResult,
} from './transactions';
export {
  bringBackPreviousWorkspace,
  replaceWorkspace,
  startWorkspace,
  useReplacedAt,
} from './workspace';

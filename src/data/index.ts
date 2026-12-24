export { addAttachment, resolveAttachmentUrl } from './attachments';
export { createBackup, readBackup } from './backup';
export {
  createDocument,
  getCachedDocument,
  loadDocument,
  retryDocument,
  saveDocument,
  useDocument,
  type DocumentEntry,
} from './documents';
export { useEntities, type EntityState } from './entity-store';
export { createIndexedDbGateway } from './gateway/indexeddb';
export { useSimulation, withSimulation } from './gateway/simulated';
export type { DataGateway, WorkspaceCollections, WorkspaceSnapshot } from './gateway/types';
export * from './indexes';
export { persistence, useSaveStatus } from './persistence';
export {
  APP_SCOPE,
  boardScope,
  redo,
  transact,
  undo,
  undoHandle,
  useHistory,
  type TransactOptions,
} from './transactions';
export { replaceWorkspace, startWorkspace } from './workspace';

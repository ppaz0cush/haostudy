export {
  changePassword,
  changePermission,
  connectAi,
  connection,
  createAccessKey,
  listAccess,
  MIN_PASSWORD_LENGTH,
  readAccount,
  revokeAccess,
  setUpPassword,
  signIn,
  signOut,
  useAccess,
} from './account';
export { readAiJob, readAiJobs, takeBackAiJob, type TakenBack } from './ai-activity';
export { addAttachment, createAttachment, resolveAttachmentUrl } from './attachments';
export {
  createBackup,
  createBackupOfKept,
  readBackup,
  type Backup,
  type RestoredBackup,
} from './backup';
export { summarize, summarizeCurrent, type ContentSummary } from './content-summary';
export { copyContent, copyText } from './copy-text';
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
export { fitSnapshot } from './fit-snapshot';
export { readUnsavedFromBefore } from './from-before';
export { isBackupDue, useLastBackup, watchForChanges } from './last-backup';
export { useEntities, type EntityState } from './entity-store';
export type { JobFilter, UndoDirection } from './gateway/activity';
export type { EarlierRecord } from './gateway/history';
export type { WorkspaceCollections, WorkspaceSnapshot } from '@/contract';
export { OutdatedAppError, SignedOutError, type DataGateway, type FileInfo } from './gateway/types';
export {
  readDrawingsThen,
  readHistory,
  readVersion,
  readVersions,
  restoreDrawingVersion,
  restorePage,
  textIdOf,
} from './history';
export * from './indexes';
export {
  currentSchemaVersion,
  migrateRecord,
  type AccessEntry,
  type ContentTable,
  type ContentVersion,
  type DrawingThen,
  type KeptWorkspace,
  type OwnerlessContent,
  type Settings,
  type TrashEntry,
} from '@/contract';
export { countLinesElsewhere } from './line-counts';
export { takeNumberedNames, useNumberedNames } from './numbered-names';
export { adoptOwnerless, readOwnerless } from './ownerless';
export { persistence, useSaveStatus } from './persistence';
export { findAttachment, readAllContent, readAttachment, readContent } from './read-content';
export { useUnreadable } from './recovery';
export { rescueData } from './rescue';
export { searchesTexts, searchTexts, type FoundItem, type FoundPage } from './search';
export { browserCopy } from './server/copy';
export { createServerGateway } from './server/gateway';
export { startSettings } from './settings';
export {
  endSharing,
  loadSharing,
  publicLinkOf,
  shareConcept,
  stopSharing,
  useIsShared,
  useSharing,
} from './sharing';
export { readStorageUse, type StorageUse } from './storage-use';
export { checkNow, checkOrFail } from './sync';
export {
  historyTurns,
  redo,
  takeTurn,
  transact,
  undo,
  undoHandle,
  changeText,
  useHistoryEpoch,
  type Contents,
  type TransactOptions,
  type UndoResult,
} from './transactions';
export { deleteForGood, readTrash, restoreFromTrash, type RestoreResult } from './trash';
export {
  drawsConcepts,
  currentUses,
  findOnlyUsedHere,
  usesOf,
  useUses,
  type OnlyUsedHere,
  type Use,
  type Uses,
} from './uses';
export {
  bringBackWorkspace,
  deleteKeptWorkspace,
  findEarlierImport,
  reloadPage,
  replaceWorkspace,
  startWorkspace,
  useKeptWorkspaces,
  type EarlierImport,
} from './workspace';

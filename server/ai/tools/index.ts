import type { Tool } from '../tool';
import { listAiActivityTool, undoAiJobTool } from './activity';
import { changeSettingsTool } from './change-settings';
import { deleteRecordsTool } from './delete-records';
import { editTextTool } from './edit-text';
import { fetchTool } from './fetch';
import { getFileTool } from './file';
import { getGraphTool } from './graph';
import { getHistoryTool } from './history';
import { listRecordsTool } from './list-records';
import { getOverviewTool } from './overview';
import { previewDeletionTool } from './preview-deletion';
import { readTextTool } from './read-text';
import { recordPracticeTool } from './record-practice';
import { deleteRenderPageTool, listRenderPagesTool, saveRenderPageTool } from './render-pages';
import { restoreTool } from './restore';
import { saveConceptsTool } from './save-concepts';
import { saveFieldTool } from './save-field';
import { saveFolderTool } from './save-folder';
import { saveLineKindTool } from './save-line-kind';
import { saveLinesTool } from './save-lines';
import { saveTableViewTool } from './save-table-view';
import { saveTopicTool } from './save-topic';
import { searchTool } from './search';
import { getSettingsTool } from './settings';
import { listTrashTool } from './trash';
import { uploadFileTool } from './upload-file';

/** Everything that an AI can do, in the order in which it reads about it. */
export const TOOLS: readonly Tool[] = [
  getOverviewTool,
  searchTool,
  fetchTool,
  listRecordsTool,
  getGraphTool,
  readTextTool,
  getFileTool,
  getHistoryTool,
  listTrashTool,
  previewDeletionTool,
  getSettingsTool,
  listRenderPagesTool,

  saveConceptsTool,
  editTextTool,
  saveLinesTool,
  saveTopicTool,
  saveFieldTool,
  saveLineKindTool,
  saveFolderTool,
  saveTableViewTool,
  recordPracticeTool,
  uploadFileTool,
  changeSettingsTool,
  deleteRecordsTool,
  saveRenderPageTool,
  deleteRenderPageTool,
  restoreTool,
  listAiActivityTool,
  undoAiJobTool,
];

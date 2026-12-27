import type { Tool } from '../tool';
import { listAiActivityTool, undoAiJobTool } from './activity';
import { changeSettingsTool } from './change-settings';
import { createGraphTool } from './create-graph';
import { deleteRecordsTool } from './delete-records';
import { editTextTool } from './edit-text';
import { fetchTool } from './fetch';
import { getFileTool } from './file';
import { getGraphTool } from './graph';
import { getHistoryTool } from './history';
import { listRecordsTool } from './list-records';
import { getOverviewTool } from './overview';
import { readTextTool } from './read-text';
import { recordPracticeTool } from './record-practice';
import { restoreTool } from './restore';
import { saveBoardTool } from './save-board';
import { saveConceptsTool } from './save-concepts';
import { saveConnectionKindTool } from './save-connection-kind';
import { saveConnectionsTool } from './save-connections';
import { saveDrawingTool } from './save-drawing';
import { saveQuestionsTool } from './save-questions';
import { saveSubpageTool } from './save-subpage';
import { saveTemplateTool } from './save-template';
import { saveTopicTool } from './save-topic';
import { saveViewTool } from './save-view';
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
  getSettingsTool,

  createGraphTool,
  saveConceptsTool,
  editTextTool,
  saveQuestionsTool,
  saveConnectionsTool,
  saveBoardTool,
  saveDrawingTool,
  saveTopicTool,
  saveSubpageTool,
  saveConnectionKindTool,
  saveViewTool,
  saveTemplateTool,
  recordPracticeTool,
  uploadFileTool,
  changeSettingsTool,
  deleteRecordsTool,
  restoreTool,
  listAiActivityTool,
  undoAiJobTool,
];

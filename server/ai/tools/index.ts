import type { Tool } from '../tool';
import { createGraphTool } from './create-graph';
import { deleteRecordsTool } from './delete-records';
import { editTextTool } from './edit-text';
import { getOverviewTool } from './overview';
import { recordPracticeTool } from './record-practice';
import { saveBoardTool } from './save-board';
import { saveConceptsTool } from './save-concepts';
import { saveConnectionKindTool } from './save-connection-kind';
import { saveConnectionsTool } from './save-connections';
import { saveDrawingTool } from './save-drawing';
import { saveQuestionsTool } from './save-questions';
import { saveSubpageTool } from './save-subpage';
import { saveTopicTool } from './save-topic';
import { searchTool } from './search';
import { uploadFileTool } from './upload-file';

/** Everything that an AI can do, in the order in which it reads about it. */
export const TOOLS: readonly Tool[] = [
  getOverviewTool,
  searchTool,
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
  recordPracticeTool,
  uploadFileTool,
  deleteRecordsTool,
];

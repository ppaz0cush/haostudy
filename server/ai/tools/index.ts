import type { Tool } from '../tool';
import { fetchTool } from './fetch';
import { getFileTool } from './file';
import { getGraphTool } from './graph';
import { getHistoryTool } from './history';
import { listRecordsTool } from './list-records';
import { getOverviewTool } from './overview';
import { readTextTool } from './read-text';
import { searchTool } from './search';
import { getSettingsTool } from './settings';
import { listTrashTool } from './trash';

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
];

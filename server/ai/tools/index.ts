import type { Tool } from '../tool';
import { listAiActivityTool, undoAiJobTool } from './activity';
import { getOverviewTool } from './overview';
import { searchTool } from './search';

/** Everything that an AI can do, in the order in which it reads about it. */
export const TOOLS: readonly Tool[] = [
  getOverviewTool,
  searchTool,
  listAiActivityTool,
  undoAiJobTool,
];

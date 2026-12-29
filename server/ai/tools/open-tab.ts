import { z } from '@hono/zod-openapi';
import { spaceAt } from '@/domain';
import { lookAtScreen } from '../../open-tab/tabs';
import { Answer, defineTool, type Tool } from '../tool';

const getScreenTool = defineTool({
  name: 'get_screen',
  title: 'What the user sees',
  description:
    'The page of HaoStudy that is open in the user’s browser right now: address, side panel, selection, and the visible content as text. Buttons are written as [Name], input fields as Name: value. For what is stored, use fetch.',
  effect: 'reads',
  input: z.strictObject({}),
  isOnlyForMain: true,
  covers: [],
  async run() {
    const { screen, text } = await lookAtScreen();
    return new Answer(screen, { type: 'text', text });
  },
});

const navigateTool = defineTool({
  name: 'navigate',
  title: 'Open something in the app',
  description:
    'Shows an item or a page of HaoStudy in the user’s browser and returns the new screen, as get_screen does. Changes only what is displayed, never the data. Refused while the user is writing or drawing in the app. Give either an id or a path.',
  effect: 'reads',
  input: z.strictObject({
    id: z.string().optional().meta({ description: 'A concept, question, board, topic or subpage' }),
    view: z.enum(['page', 'side_panel', 'graph']).optional().meta({
      description:
        'How to show a concept or a question: as a page (default), beside the page that is open, or in the middle of its connections',
    }),
    path: z.string().optional().meta({
      description:
        'The url from an answer, or a page of the app: /knowledge, /questions, /boards, /revision, /settings/appearance …',
    }),
  }),
  isOnlyForMain: true,
  covers: [],
  async run({ origin }, { path, ...rest }) {
    // The tab can be at another name of the same computer than the AI: localhost, 127.0.0.1.
    const inApp = path?.startsWith(`${origin}/`) ? path.slice(origin.length) : null;
    const { screen, text } = await lookAtScreen({
      ...rest,
      path: inApp ?? path,
      space: inApp === null ? undefined : spaceAt(inApp),
    });
    return new Answer(screen, { type: 'text', text });
  },
});

/** Not among the others, because they only exist on the user's own computer (`server/open-tab`). */
export const OPEN_TAB_TOOLS: readonly Tool[] = [getScreenTool, navigateTool];

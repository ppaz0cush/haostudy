import { z } from '@hono/zod-openapi';
import { getOverview } from '../../overview/overview';
import { fitting, withShortTexts } from '../size';
import { defineTool } from '../tool';

/** This has no input to ask for less with, so it has to fit by itself. */
const ROOM = { topics: 16_000, fields: 6_000, folders: 7_000, lineKinds: 4_000 };

export const getOverviewTool = defineTool({
  name: 'get_overview',
  title: 'Overview',
  description:
    'Start here. What the words of the app mean, how much there is, all topics as a tree with how well the user knows them, his fields with their choices, the types of concepts, his folders with their table views, and the kinds of line, all with their ids. `mayChange` says whether he has allowed you to change something.',
  effect: 'reads',
  input: z.strictObject({}),
  covers: ['GET /overview'],
  async run({ env, session }) {
    const overview = withShortTexts(await getOverview(env.DB), 1_000);
    const { topics, fields, folders, lineKinds } = overview;
    const shown = {
      topics: fitting(topics, ROOM.topics),
      fields: fitting(fields, ROOM.fields),
      folders: fitting(folders, ROOM.folders),
      lineKinds: fitting(lineKinds, ROOM.lineKinds),
    };
    const isCut = Object.entries(shown).some(
      ([name, { length }]) => length < overview[name as keyof typeof shown].length,
    );
    return {
      ...overview,
      ...shown,
      ...(isCut && {
        more: `Not all fit in here: there are ${topics.length} topics, ${fields.length} fields, ${folders.length} folders and ${lineKinds.length} kinds of line. list_records has all of them`,
      }),
      mayChange: session.permission === 'write',
    };
  },
});

import { z } from '@hono/zod-openapi';
import { getOverview } from '../../overview/overview';
import { fitting, shortRecord, withShortTexts } from '../size';
import { defineTool } from '../tool';

/** This has no input to ask for less with, so it has to fit by itself. */
const ROOM_FOR_TOPICS = 22_000;
const ROOM_FOR_KINDS = 8_000;

export const getOverviewTool = defineTool({
  name: 'get_overview',
  title: 'Overview',
  description:
    'Start here. What the words mean, how much there is, all topics and kinds of connection with their ids, and how well the user knows each topic. `mayChange` says whether the user has allowed you to change something.',
  effect: 'reads',
  input: z.strictObject({}),
  covers: ['GET /overview'],
  async run({ env, session }) {
    const { topics, connectionKinds: kinds, ...overview } = await getOverview(env.DB);
    const shownTopics = fitting(
      topics.map((topic) => shortRecord(topic, 300)),
      ROOM_FOR_TOPICS,
    );
    const shownKinds = fitting(withShortTexts(kinds, 100), ROOM_FOR_KINDS);
    const isComplete = shownTopics.length === topics.length && shownKinds.length === kinds.length;
    return {
      ...overview,
      topics: shownTopics,
      connectionKinds: shownKinds,
      ...(!isComplete && {
        more: `There are ${topics.length} topics and ${kinds.length} kinds of connection. list_records has all of them`,
      }),
      mayChange: session.permission === 'write',
    };
  },
});

import { z } from '@hono/zod-openapi';
import { CHOICES, isPreference, type Preferences } from '@/domain';
import { readSettings } from '../../settings/settings';
import { readStorageUse } from '../../settings/storage';
import { defineTool } from '../tool';
import { describeSearchTemplates } from './save-search-template';

/** What a setting is about, because its name does not say everything. The compiler asks for each of them. */
export const MEANING: Readonly<Record<keyof Preferences, string>> = {
  theme: 'Dark or light. "system" follows the computer',
  density: 'How high the rows of tables are',
  interfaceScale: 'How large everything but the texts is',
  documentWidth: 'How wide a text is on a full page',
  documentTextSize: 'How large the letters of texts are',
  boardGrid: 'Whether boards show a grid',
  boardSnap: 'Whether concepts on boards jump to the grid when they are moved',
  boardMinimap: 'Whether boards show a small map of everything',
  boardLabels: 'Whether boards always say how things are connected, or only when it is needed',
  boardTool: 'What the mouse does on an empty place of a board: move it (hand) or select',
  newNodeShape: 'The shape of concepts that are put on a board',
  explorationDepth: 'How many steps around a concept Explore shows at first',
};

export const getSettingsTool = defineTool({
  name: 'get_settings',
  title: 'Settings',
  description:
    'What the user has chosen for how the app looks and behaves, with everything that can be chosen; the templates of his search, which are filters with a name (save_search_template), of both workspaces; how much space his data take; and when he has last downloaded a backup. The password, keys and connected AIs are not here, because only he can see them in the app.',
  effect: 'reads',
  input: z.strictObject({}),
  isOnlyForMain: true,
  covers: ['GET /settings', 'GET /storage'],
  async run({ env }) {
    const [stored, storage] = await Promise.all([readSettings(env.DB), readStorageUse(env)]);
    const names = Object.keys(CHOICES) as (keyof Preferences)[];
    return {
      settings: names.map((name) => {
        const chosen = stored[`preferences.${name}`];
        const [standard, ...others] = CHOICES[name];
        return {
          name,
          meaning: MEANING[name],
          value: isPreference(name, chosen) ? chosen : standard,
          choices: [...new Set([standard, ...others])],
          default: standard,
        };
      }),
      searchTemplates: describeSearchTemplates(stored),
      lastBackup: {
        at: stored['last-backup.at'] ?? null,
        changedSince: stored['last-backup.changedSince'] ?? null,
      },
      storage,
    };
  },
});

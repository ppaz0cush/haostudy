import { z } from '@hono/zod-openapi';
import { CHOICES, isPreference, SPACES, type Preferences } from '@/domain';
import { readSettings } from '../../settings/settings';
import { readStorageUse } from '../../settings/storage';
import { defineTool } from '../tool';

/** What a setting is about, because its name does not say everything. The compiler asks for each of them. */
export const MEANING: Readonly<Record<keyof Preferences, string>> = {
  theme: 'Dark or light. "system" follows the computer',
  density: 'How high the rows of tables are',
  interfaceScale: 'How large everything but the texts is',
  documentWidth: 'How wide a text is on a full page',
  documentTextSize: 'How large the letters of texts are',
  boardGrid: 'Whether knowledge graphs show a grid',
  boardSnap: 'Whether nodes of a knowledge graph jump to the grid when they are moved',
  boardMinimap: 'Whether knowledge graphs show a small map of everything',
  boardLabels: 'Whether the arrows of a graph always have their words, or only when it is needed',
  boardTool: 'What the mouse does on an empty place of a graph: move it (hand) or select',
  newNodeShape: 'The shape of new nodes in a knowledge graph',
  explorationDepth: 'How many steps around a concept Explore shows at first',
};

export const getSettingsTool = defineTool({
  name: 'get_settings',
  title: 'Settings',
  description:
    'What the user has chosen for how the app looks and behaves, with everything that can be chosen; how much space his data take; and when he has last downloaded a backup of each workspace. The password, keys and connected AIs are not here, because only he can see them in the app.',
  effect: 'reads',
  input: z.strictObject({}),
  isForAll: true,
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
      // `src/data/last-backup.ts` writes them.
      lastBackup: Object.fromEntries(
        SPACES.map((space) => [
          space,
          {
            at: stored[`backup-of-${space}.at`] ?? null,
            changedSince: stored[`backup-of-${space}.changedSince`] ?? null,
          },
        ]),
      ),
      storage,
    };
  },
});

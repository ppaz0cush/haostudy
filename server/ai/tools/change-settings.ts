import { z } from '@hono/zod-openapi';
import { CHOICES, isPreference, type Preferences } from '@/domain';
import { ApiError } from '../../http/errors';
import { changeSettings, readSettings } from '../../settings/settings';
import { defineChange } from '../tool';
import { MEANING } from './settings';

const NAMES = Object.keys(CHOICES) as (keyof Preferences)[];

/** An input for each setting, so that an AI sees what can be chosen without asking first. */
const choices = z.strictObject(
  Object.fromEntries(
    NAMES.map((name) => {
      const values = [...new Set<string | number | boolean>(CHOICES[name])];
      const field = values.includes(true) ? z.boolean() : z.literal(values);
      return [name, field.optional().meta({ description: MEANING[name] })];
    }),
  ),
);

export const changeSettingsTool = defineChange({
  name: 'change_settings',
  title: 'Change settings',
  description:
    'Changes how the app looks and behaves for the user, on all his computers: only what you send, everything else stays. Only when he asks for it, for example "make HaoStudy light". The answer has each setting with its value from `before`. His password, keys and connected AIs can only be changed by him in the app.',
  effect: 'changes',
  input: choices,
  isOnlyForMain: true,
  covers: ['POST /settings'],
  async run({ editor }, given) {
    const chosen = NAMES.filter((name) => given[name] !== undefined);
    if (chosen.length === 0) throw new ApiError('bad_request', 'Send at least one setting');
    const stored = await readSettings(editor.db);
    await changeSettings(
      editor,
      Object.fromEntries(chosen.map((name) => [`preferences.${name}`, given[name]])),
    );
    return {
      changed: chosen.map((name) => {
        const before = stored[`preferences.${name}`];
        const [standard] = CHOICES[name];
        return {
          name,
          value: given[name],
          before: isPreference(name, before) ? before : standard,
        };
      }),
    };
  },
});

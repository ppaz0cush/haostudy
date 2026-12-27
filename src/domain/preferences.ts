import { NODE_SHAPES } from './entities';

/** What the user can choose in Settings. The first value of each applies until he chooses another one. */
export const CHOICES = {
  theme: ['dark', 'light', 'system'],
  density: ['compact', 'comfortable'],
  interfaceScale: ['default', 'small', 'large'],
  documentWidth: ['normal', 'wide'],
  documentTextSize: ['default', 'small', 'large'],
  boardGrid: [true, false],
  boardSnap: [false, true],
  boardMinimap: [false, true],
  boardLabels: ['auto', 'always'],
  boardTool: ['hand', 'select'],
  newNodeShape: ['rounded', ...NODE_SHAPES],
  explorationDepth: [1, 2, 3],
} as const;

export type Preferences = {
  -readonly [K in keyof typeof CHOICES]: (typeof CHOICES)[K][number];
};

/** Whether this version of the app knows a preference that comes from somewhere else, and its value. */
export const isPreference = (name: string, value: unknown): boolean =>
  Object.hasOwn(CHOICES, name) &&
  (CHOICES[name as keyof Preferences] as readonly unknown[]).includes(value);

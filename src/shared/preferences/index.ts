import { useEffect } from 'react';
import { NODE_SHAPES } from '@/domain';
import { createPersistedStore, z, type Remembered } from '../lib/persisted-store';

/** What can be chosen. The first value of each applies until the user chooses another one. */
const CHOICES = {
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

const REMEMBERED = Object.fromEntries(
  Object.entries(CHOICES).map(([name, values]) => [name, z.literal([...values]).catch(values[0])]),
) as unknown as Remembered<Preferences>;

/** Whether this version of the app knows a preference that comes from somewhere else, and its value. */
export const isPreference = (name: string, value: unknown): boolean =>
  Object.hasOwn(CHOICES, name) &&
  (CHOICES[name as keyof Preferences] as readonly unknown[]).includes(value);

/**
 * The same on all computers: `src/data` exchanges them with the server. This copy in the browser is what the first
 * screen is shown with.
 */
export const usePreferences = createPersistedStore('preferences', REMEMBERED);

export const setPreferences = (patch: Partial<Preferences>): void => usePreferences.setState(patch);

const systemPrefersLight = () => window.matchMedia('(prefers-color-scheme: light)');

function resolveTheme(theme: Preferences['theme']): 'dark' | 'light' {
  if (theme !== 'system') return theme;
  return systemPrefersLight().matches ? 'light' : 'dark';
}

const FONT_SIZES = { small: '15px', default: '16px', large: '17.5px' } as const;
const DOCUMENT_TEXT = { small: '0.875rem', default: '0.9375rem', large: '1.0625rem' } as const;
const DOCUMENT_WIDTH = { normal: '46rem', wide: '68rem' } as const;

/** The height of a line in the interface, in pixels: `--text-base--line-height`. */
export const lineHeightOf = (scale: Preferences['interfaceScale']): number =>
  1.25 * Number.parseFloat(FONT_SIZES[scale]);

/** Reflects preferences on <html>, where the design tokens read them. */
export function useApplyPreferences(): void {
  const preferences = usePreferences();
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      root.dataset.theme = resolveTheme(preferences.theme);
      // The browser draws the frame around the app when it has a window of its own.
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', getComputedStyle(root).getPropertyValue('--panel'));
    };
    apply();
    root.style.setProperty('--ui-font-size', FONT_SIZES[preferences.interfaceScale]);
    root.style.setProperty('--doc-font-size', DOCUMENT_TEXT[preferences.documentTextSize]);
    root.style.setProperty('--doc-width', DOCUMENT_WIDTH[preferences.documentWidth]);
    const media = systemPrefersLight();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [preferences]);
}

export function useResolvedTheme(): 'dark' | 'light' {
  return resolveTheme(usePreferences((state) => state.theme));
}

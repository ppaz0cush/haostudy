import { useEffect } from 'react';
import { CHOICES, type Preferences } from '@/domain';
import { createPersistedStore, z, type Remembered } from '../lib/persisted-store';

const REMEMBERED = Object.fromEntries(
  Object.entries(CHOICES).map(([name, values]) => [name, z.literal([...values]).catch(values[0])]),
) as unknown as Remembered<Preferences>;

/**
 * The same on all computers: `src/data` exchanges them with the server. This copy in the browser is what the first
 * screen is shown with.
 */
export const usePreferences = createPersistedStore('preferences', REMEMBERED, { isShared: true });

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

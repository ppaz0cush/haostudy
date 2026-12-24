import { useEffect } from 'react';
import type { NodeShape } from '@/domain';
import { createPersistedStore } from '../lib/persisted-store';

export interface Preferences {
  theme: 'dark' | 'light' | 'system';
  density: 'compact' | 'comfortable';
  interfaceScale: 'small' | 'default' | 'large';
  documentWidth: 'normal' | 'wide';
  documentTextSize: 'small' | 'default' | 'large';
  boardGrid: boolean;
  boardSnap: boolean;
  boardMinimap: boolean;
  boardLabels: 'auto' | 'always';
  boardTool: 'hand' | 'select';
  newNodeShape: NodeShape;
  explorationDepth: number;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'dark',
  density: 'compact',
  interfaceScale: 'default',
  documentWidth: 'normal',
  documentTextSize: 'default',
  boardGrid: true,
  boardSnap: false,
  boardMinimap: false,
  boardLabels: 'auto',
  boardTool: 'hand',
  newNodeShape: 'rounded',
  explorationDepth: 1,
};

export const usePreferences = createPersistedStore('preferences', DEFAULT_PREFERENCES);

export const setPreferences = (patch: Partial<Preferences>): void => usePreferences.setState(patch);

const systemPrefersLight = () => window.matchMedia('(prefers-color-scheme: light)');

export function resolveTheme(theme: Preferences['theme']): 'dark' | 'light' {
  if (theme !== 'system') return theme;
  return systemPrefersLight().matches ? 'light' : 'dark';
}

const FONT_SIZES = { small: '15px', default: '16px', large: '17.5px' } as const;
const DOCUMENT_TEXT = { small: '0.875rem', default: '0.9375rem', large: '1.0625rem' } as const;
const DOCUMENT_WIDTH = { normal: '46rem', wide: '68rem' } as const;

/** Reflects preferences on <html>, where the design tokens read them. */
export function useApplyPreferences(): void {
  const preferences = usePreferences();
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      root.dataset.theme = resolveTheme(preferences.theme);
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

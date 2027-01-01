import { useLoaded } from '@/shared/hooks/use-loaded';
import { loadFont } from './text-lines';

/** False until everything that depends on the size of words can be drawn. Without the font, it is only a little less exact. */
export const useFont = (): boolean =>
  useLoaded(null, () =>
    loadFont().then(
      () => true,
      () => true,
    ),
  ).value ?? false;

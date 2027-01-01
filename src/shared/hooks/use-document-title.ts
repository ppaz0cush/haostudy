import { useEffect } from 'react';
import { SPACE, SPACE_NAMES } from '../config/space';

const WORKSPACE = SPACE_NAMES[SPACE];

/** `at` is for a page that belongs to neither workspace. */
export function useDocumentTitle(title: string | undefined, at = WORKSPACE): void {
  useEffect(() => {
    document.title = title ? `${title} · ${at}` : at;
  }, [title, at]);
}

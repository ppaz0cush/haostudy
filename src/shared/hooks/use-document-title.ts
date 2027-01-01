import { useEffect } from 'react';
import { SPACE } from '../config/space';

const WORKSPACE = { tech: 'Tech', life: 'Life' }[SPACE];

/** `at` is for a page that belongs to neither workspace. */
export function useDocumentTitle(title: string | undefined, at = WORKSPACE): void {
  useEffect(() => {
    document.title = title ? `${title} · ${at}` : at;
  }, [title, at]);
}

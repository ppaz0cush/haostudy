import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { create } from 'zustand';
import type { Id } from '@/domain';
import { routes } from './routes';

export type PeekType = 'concept' | 'question';
export interface PeekTarget {
  type: PeekType;
  id: Id;
}

const PARAM = 'peek';

const parsePeek = (value: string | null): PeekTarget | null => {
  const [type, id] = value?.split(':') ?? [];
  return id && (type === 'concept' || type === 'question') ? { type, id } : null;
};

export const peekHref = ({ type, id }: PeekTarget): string =>
  type === 'concept' ? routes.concept(id) : routes.question(id);

/**
 * The side panel. What it shows is part of the URL (?peek=concept:<id>), so it survives a
 * reload, works with the browser's back button, and the page behind it stays as it is.
 */
export function usePeek() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useLocation() as { state: unknown };
  const target = parsePeek(params.get(PARAM));

  const update = (next: PeekTarget | null, replace: boolean) => {
    const query = new URLSearchParams(window.location.search);
    if (next) query.set(PARAM, `${next.type}:${next.id}`);
    else query.delete(PARAM);
    // Keep the value readable; ":" does not need escaping in a query.
    const search = query.toString().replaceAll('%3A', ':');
    void navigate({ search }, { replace, state });
  };

  return {
    target,
    open: (next: PeekTarget, options: { replace?: boolean } = {}) => {
      if (next.type !== target?.type || next.id !== target.id) {
        update(next, options.replace ?? false);
      }
    },
    close: () => update(null, false),
  };
}

/**
 * The list the panel was opened from, in its visible order, so that the panel can step to the
 * previous and next item.
 */
export const usePeekList = create<{ type: PeekType | null; ids: readonly Id[] }>()(() => ({
  type: null,
  ids: [],
}));

export const setPeekList = (type: PeekType, ids: readonly Id[]): void =>
  usePeekList.setState({ type, ids });

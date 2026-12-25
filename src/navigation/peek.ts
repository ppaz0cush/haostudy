import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { create } from 'zustand';
import type { Id } from '@/domain';
import { blockIn, type PassageTarget } from './passage';
import { routes } from './routes';

export type PeekType = 'concept' | 'question';
export interface PeekTarget {
  type: PeekType;
  id: Id;
  /** The block of its text to go to. */
  blockId?: Id | undefined;
}

const PARAM = 'peek';

const parsePeek = (value: string | null): PeekTarget | null => {
  const [type, id, ...block] = value?.split(':') ?? [];
  return id && (type === 'concept' || type === 'question')
    ? { type, id, blockId: block.join(':') || undefined }
    : null;
};
const formatPeek = ({ type, id, blockId }: PeekTarget): string =>
  [type, id, ...(blockId ? [blockId] : [])].join(':');

export const peekHref = ({ type, id, blockId }: PeekTarget): string =>
  type === 'concept' ? routes.concept(id, blockId) : routes.question(id, blockId);

/** The concept or question that an address leads to, the opposite of `peekHref`. */
export function peekTargetOf(href: string): PeekTarget | null {
  const [, type, id, hash = ''] = /^\/(concept|question)s\/([\w-]+)(#.*)?$/.exec(href) ?? [];
  return id ? { type: type as PeekType, id, blockId: blockIn(hash) } : null;
}

/** Counts how often a passage was chosen, because choosing the same one again leaves the address as it is. */
const useRequests = create<{ count: number }>()(() => ({ count: 0 }));

/**
 * The side panel. What it shows is part of the URL (?peek=concept:<id>), so it survives a
 * reload, works with the browser's back button, and the page behind it stays as it is.
 */
export function usePeek() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useLocation() as { state: unknown };
  const { count } = useRequests();
  const target = parsePeek(params.get(PARAM));
  const passage: PassageTarget | null = target?.blockId
    ? { blockId: target.blockId, request: count }
    : null;

  const update = (next: PeekTarget | null, replace: boolean) => {
    const query = new URLSearchParams(window.location.search);
    if (next) query.set(PARAM, formatPeek(next));
    else query.delete(PARAM);
    // Keep the value readable; ":" does not need escaping in a query.
    const search = query.toString().replaceAll('%3A', ':');
    void navigate({ search, hash: window.location.hash }, { replace, state });
  };

  return {
    target,
    /** Where to go in the text of the target. */
    passage,
    open: (next: PeekTarget, options: { replace?: boolean } = {}) => {
      if (next.blockId) useRequests.setState(({ count: before }) => ({ count: before + 1 }));
      const isOpen = next.type === target?.type && next.id === target.id;
      const isElsewhere = next.blockId !== undefined && next.blockId !== target?.blockId;
      if (!isOpen || isElsewhere) update(next, options.replace ?? false);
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

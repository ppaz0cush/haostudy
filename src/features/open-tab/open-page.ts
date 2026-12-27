import type { PageRequest } from '@/contract';
import { useEntities } from '@/data';
import { useOpenDrawing } from '@/features/drawings';
import { isPage, routes } from '@/navigation';

export type Navigate = (path: string) => void | Promise<void>;

/** Until a page has appeared with what is in it. */
const SETTLING = 400;

/** Shows what an AI has asked for, unless that would interrupt the user. */
export async function openPage(request: PageRequest, navigate: Navigate): Promise<void> {
  const occupation = findOccupation();
  if (occupation) {
    throw new Error(`The user is ${occupation} at the moment. Nothing was opened. Try again later`);
  }
  await navigate(findPath(request));
  await new Promise((resolve) => setTimeout(resolve, SETTLING));
}

/**
 * What the user does right now that opening a page would interrupt: the next keys would act on the new page. Whoever talks to the AI in another
 * window has no cursor here.
 */
function findOccupation(): 'drawing' | 'writing' | null {
  if (useOpenDrawing.getState().id) return 'drawing';
  // Matches everything that text can be typed into, also a rich-text editor.
  const inText = document.activeElement?.matches(':read-write') ?? false;
  return document.hasFocus() && inText ? 'writing' : null;
}

/** The address inside of the app that shows what was asked for. */
function findPath({ id, view, path }: PageRequest): string {
  if ((id === undefined) === (path === undefined)) throw new Error('Give either an id or a path');
  if (id !== undefined) return findPathOf(id, view);
  const { origin } = window.location;
  const target = URL.parse(path!, origin);
  if (target?.origin !== origin || !isPage(target.pathname)) {
    throw new Error(`"${path}" is not a page of the app`);
  }
  return target.pathname + target.search + target.hash;
}

function findPathOf(id: string, view: PageRequest['view']): string {
  const { concepts, questions, boards, topics, subpages } = useEntities.getState();
  const type = concepts.has(id) ? 'concept' : questions.has(id) ? 'question' : null;
  if (type && view === 'graph') return routes.explore(id);
  if (type && view === 'side_panel') {
    const { pathname, searchParams } = new URL(window.location.href);
    searchParams.set('peek', `${type}:${id}`);
    return `${pathname}?${searchParams.toString().replaceAll('%3A', ':')}`;
  }
  if (type) return routes[type](id);
  if (boards.has(id)) return routes.board(id);
  if (topics.has(id)) return routes.topic(id);
  const subpage = subpages.get(id);
  if (subpage) return routes.subpage(subpage);
  throw new Error(`There is no concept, question, board, topic or subpage with the id "${id}"`);
}

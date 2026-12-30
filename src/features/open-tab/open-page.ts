import type { PageRequest } from '@/contract';
import { useEntities } from '@/data';
import { currentDrawing } from '@/features/drawings';
import { isPage, pathOf, routes } from '@/navigation';
import { SPACE } from '@/shared/config/space';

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
  if (currentDrawing()) return 'drawing';
  // Matches everything that text can be typed into, also a rich-text editor.
  const inText = document.activeElement?.matches(':read-write') ?? false;
  return document.hasFocus() && inText ? 'writing' : null;
}

/** The address inside of the app that shows what was asked for. */
function findPath({ id, view, path, space }: PageRequest): string {
  if ((id === undefined) === (path === undefined)) throw new Error('Give either an id or a path');
  if (id !== undefined) return findPathOf(id, view);
  const inWorkspace = space === undefined || space === SPACE ? pathOf(path!) : null;
  if (inWorkspace === null || !isPage(inWorkspace.replace(/[?#].*/, ''))) {
    throw new Error(
      `"${path}" is not a page of the app, or not one of the workspace that is open: ${SPACE}. Only the user goes to the other one`,
    );
  }
  return inWorkspace;
}

function findPathOf(id: string, view: PageRequest['view']): string {
  const { concepts, questions, boards, topics, subpages } = useEntities.getState();
  const type = concepts.has(id) ? 'concept' : questions.has(id) ? 'question' : null;
  if (type && view === 'graph') return routes.explore(id);
  if (type && view === 'side_panel') {
    const { origin, href } = window.location;
    const { pathname, searchParams } = new URL(pathOf(href)!, origin);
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

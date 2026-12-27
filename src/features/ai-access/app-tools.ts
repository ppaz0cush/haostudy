import { currentSchemaVersion, useEntities, useSaveStatus } from '@/data';
import type { Id } from '@/domain';
import { useOpenDrawing } from '@/features/drawings';
import { isPage, routes } from '@/navigation';
import { BUILD } from '@/shared/config/build-info';
import { usePreferences } from '@/shared/preferences';
import { SHORTCUTS } from '@/shared/shortcuts';
import { describeElement } from './describe-element';
import { json, shorten } from './read-tools';
import type { ToolContent } from './tools';

/**
 * The view state an AI may read. It is a list on purpose: the same storage holds the access key
 * and complete records that are not saved yet.
 */
const READABLE_SETTINGS = [
  'shell',
  'table-concepts',
  'table-topic-concepts',
  'table-questions',
  'table-topic-questions',
  'table-boards',
  'practice-options',
  'practice-session',
  'last-backup',
  'last-connection',
  'concept-panel',
  'simulation',
];

export function getSettings(): ToolContent[] {
  const { phase, unsaved } = useSaveStatus.getState();
  return [
    json({
      preferences: usePreferences.getState(),
      // Null: never changed, so the defaults apply.
      viewState: Object.fromEntries(READABLE_SETTINGS.map((name) => [name, storedState(name)])),
      savedViews: [...useEntities.getState().savedViews.values()],
      shortcuts: Object.fromEntries(
        Object.entries(SHORTCUTS).map(([name, { keys, label }]) => [name, { keys, label }]),
      ),
      saving: { phase, unsavedChanges: unsaved },
      version: BUILD,
      dataVersion: currentSchemaVersion(),
      address: window.location.origin,
      browser: navigator.userAgent,
    }),
  ];
}

function storedState(name: string): unknown {
  try {
    const stored = JSON.parse(localStorage.getItem(`haostudy:${name}`) ?? 'null') as {
      state?: unknown;
    } | null;
    return stored?.state ?? null;
  } catch {
    return null;
  }
}

const MAX_SCREEN = 30_000;

export function getScreen(): ToolContent[] {
  const { pathname, search } = window.location;
  const selectedNodes = [...document.querySelectorAll('.react-flow__node.selected')].map(
    (node) => node.getAttribute('data-id') ?? '',
  );
  const parts = [
    ['Page', document.querySelector('main')],
    ['Side panel', document.querySelector('main ~ aside')],
    ...[...document.querySelectorAll('[data-overlay], [role="dialog"]')].map(
      (element) => ['Open on top', element] as const,
    ),
  ] as const;
  const content = parts
    .flatMap(([name, element]) => (element ? [`=== ${name} ===\n${describeElement(element)}`] : []))
    .join('\n\n');
  return [
    json({
      path: pathname + search,
      title: document.title,
      theme: document.documentElement.dataset.theme,
      size: { width: window.innerWidth, height: window.innerHeight },
      // While it is hidden, the browser may not have drawn the latest changes.
      visible: document.visibilityState === 'visible',
      selectedNodes,
      openDrawing: useOpenDrawing.getState().id,
      note: 'Long tables only contain the rows that are scrolled into view.',
    }),
    { type: 'text', text: shorten(content, MAX_SCREEN) },
  ];
}

interface NavigateArgs {
  id?: Id;
  view?: 'page' | 'side_panel' | 'graph';
  path?: string;
}

/** The address inside of the app that shows what was asked for. */
function resolvePath(args: NavigateArgs, current: string = window.location.href): string {
  if ((args.id === undefined) === (args.path === undefined)) {
    throw new Error('Give either an id or a path.');
  }
  if (args.path !== undefined) {
    const { origin } = new URL(current);
    const target = new URL(args.path, origin);
    if (target.origin !== origin || !isPage(target.pathname)) {
      throw new Error(`"${args.path}" is not a page of the app.`);
    }
    return target.pathname + target.search;
  }
  const id = args.id!;
  const { concepts, questions, boards, topics, subpages } = useEntities.getState();
  const type = concepts.has(id) ? 'concept' : questions.has(id) ? 'question' : null;
  if (type && args.view === 'graph') return routes.explore(id);
  if (type && args.view === 'side_panel') {
    const { pathname, searchParams } = new URL(current);
    searchParams.set('peek', `${type}:${id}`);
    return `${pathname}?${searchParams.toString().replaceAll('%3A', ':')}`;
  }
  if (type === 'concept') return routes.concept(id);
  if (type === 'question') return routes.question(id);
  if (boards.has(id)) return routes.board(id);
  if (topics.has(id)) return routes.topic(id);
  const subpage = subpages.get(id);
  if (subpage) return routes.subpage(subpage);
  throw new Error(`There is no concept, question, board, topic or subpage with the id "${id}".`);
}

/**
 * What the user does right now that opening a page would interrupt: the next keys would act on the
 * new page. Whoever talks to the assistant in another window has no cursor here.
 */
function findOccupation(): 'drawing' | 'writing' | null {
  if (useOpenDrawing.getState().id) return 'drawing';
  // Matches everything that text can be typed into, also a rich-text editor.
  const inText = document.activeElement?.matches(':read-write') ?? false;
  return document.hasFocus() && inText ? 'writing' : null;
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 400));

export async function openInApp(
  args: NavigateArgs,
  navigate: (path: string) => void | Promise<void>,
): Promise<ToolContent[]> {
  const occupation = findOccupation();
  if (occupation) {
    throw new Error(
      `The user is ${occupation} at the moment. Nothing was opened. Try again later.`,
    );
  }
  await navigate(resolvePath(args));
  await settled();
  return getScreen();
}

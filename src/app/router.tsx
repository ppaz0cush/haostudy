import type { ComponentType } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import type { Space } from '@/domain';
import { PAGES_BASE, SPACE } from '@/shared/config/space';
import { leaveOldAddress } from './old-addresses';
import { RouteError } from './shell/RouteError';
import { AppShell } from './shell/AppShell';

/** A page whose code is loaded when it is first visited. */
function page<K extends string>(
  path: string,
  load: () => Promise<Record<K, ComponentType>>,
  name: K,
): RouteObject {
  return { path, ...contentOf(load, name) };
}

const contentOf = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => ({
  lazy: async () => ({ Component: (await load())[name] }),
  errorElement: <RouteError />,
});

const tables = () => import('@/features/tables/pages');
const concepts = () => import('@/features/concepts/pages');
const practice = () => import('@/features/practice/pages');
const exploration = () => import('@/features/exploration/pages');
const history = () => import('@/features/history/pages');
const aiActivity = () => import('@/features/ai-activity/pages');
const settings = () => import('@/features/settings/pages');

/** Every page of a workspace. */
export const pagesOf = (space: Space): RouteObject[] => [
  { index: true, ...contentOf(tables, 'StartPage') },
  page('folders/:folderId', tables, 'FolderPage'),
  page('concepts/:conceptId', concepts, 'ConceptPage'),
  page('explore/:centerId', exploration, 'ExplorePage'),
  ...(space === 'tech' ? [page('practice', practice, 'PracticePage')] : []),
  page('trash', history, 'TrashPage'),
  page('ai-activity', aiActivity, 'AiActivityPage'),
  page('ai-activity/:jobId', aiActivity, 'AiJobPage'),
  page('settings/:section?/:itemId?', settings, 'SettingsPage'),
];

// Before the router reads the address, now and whenever somebody goes back: a tab that was open before an update still has old addresses behind it.
leaveOldAddress();
window.addEventListener('popstate', leaveOldAddress);

export const router = createBrowserRouter(
  [
    {
      element: <AppShell />,
      errorElement: <RouteError />,
      hydrateFallbackElement: <></>,
      children: [...pagesOf(SPACE), { path: '*', element: <RouteError notFound /> }],
    },
  ],
  { basename: PAGES_BASE },
);

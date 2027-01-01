import type { ComponentType } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { isNewSpace, type Space } from '@/domain';
import { PAGES_BASE, SPACE } from '@/shared/config/space';
import { ConceptOfOldAddress } from './ConceptOfOldAddress';
import { leaveOldAddress } from './old-addresses';
import { RouteError } from './shell/RouteError';
import { AppShell } from './shell/AppShell';
import { START_PAGE } from './shell/pages';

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

const knowledge = () => import('@/features/knowledge/pages');
const questions = () => import('@/features/questions/pages');
const boards = () => import('@/features/boards/pages');
const exploration = () => import('@/features/exploration/pages');
const revision = () => import('@/features/revision/pages');
const history = () => import('@/features/history/pages');
const aiActivity = () => import('@/features/ai-activity/pages');
const settings = () => import('@/features/settings/pages');
const tables = () => import('@/features/tables/pages');
const concepts = () => import('@/features/concepts/pages');
const practice = () => import('@/features/practice/pages');

const aboutQuestions = [
  page('questions', questions, 'QuestionsPage'),
  page('questions/pages/:subpageId', questions, 'QuestionsPage'),
  page('questions/:questionId', questions, 'QuestionPage'),
  page('questions/:questionId/attempts/:attemptId', questions, 'AttemptPage'),
  page('revision', revision, 'RevisionPage'),
  page('revision/practice', revision, 'PracticePage'),
];

const explore = page('explore/:centerId', exploration, 'ExplorePage');
const aboutConnections = [
  page('boards', boards, 'BoardsPage'),
  page('boards/pages/:subpageId', boards, 'BoardsPage'),
  page('boards/:boardId', boards, 'BoardPage'),
  explore,
  page('topics/:topicId/:tab?', revision, 'TopicPage'),
];

const everywhere = [
  page('trash', history, 'TrashPage'),
  page('ai-activity', aiActivity, 'AiActivityPage'),
  page('ai-activity/:jobId', aiActivity, 'AiJobPage'),
  page('settings/:section?/:itemId?', settings, 'SettingsPage'),
];

const inOld = (space: Space): RouteObject[] => [
  { index: true, element: <Navigate to={START_PAGE.path} replace /> },
  page('knowledge', knowledge, 'KnowledgePage'),
  page('knowledge/pages/:subpageId', knowledge, 'KnowledgePage'),
  page('concepts/:conceptId', knowledge, 'ConceptPage'),
  page('templates/:templateId', knowledge, 'TemplatePage'),
  ...(space === 'wiki' ? [page('topics/:topicId/:tab?', knowledge, 'WikiTag')] : aboutConnections),
  ...(space === 'main' ? aboutQuestions : []),
];

/** What these were is a concept with the same id there, and its texts and drawings still lead to the old address. */
const AT_OLD_ADDRESS = ['questions/:questionId', 'boards/:boardId', 'templates/:templateId'];

const inNew = (space: Space): RouteObject[] => [
  { index: true, ...contentOf(tables, 'StartPage') },
  page('folders/:folderId', tables, 'FolderPage'),
  page('concepts/:conceptId', concepts, 'ConceptPage'),
  ...(space === 'tech' ? [page('practice', practice, 'PracticePage')] : []),
  explore,
  ...AT_OLD_ADDRESS.map((path) => ({ path, element: <ConceptOfOldAddress /> })),
];

/** Every page of a workspace. */
export const pagesOf = (space: Space): RouteObject[] => [
  ...(isNewSpace(space) ? inNew(space) : inOld(space)),
  ...everywhere,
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

import type { ComponentType } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { HAS_QUESTIONS, IS_WIKI, PAGES_BASE } from '@/shared/config/space';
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
  return {
    path,
    lazy: async () => ({ Component: (await load())[name] }),
    errorElement: <RouteError />,
  };
}

const knowledge = () => import('@/features/knowledge/pages');
const questions = () => import('@/features/questions/pages');
const boards = () => import('@/features/boards/pages');
const exploration = () => import('@/features/exploration/pages');
const revision = () => import('@/features/revision/pages');
const history = () => import('@/features/history/pages');
const aiActivity = () => import('@/features/ai-activity/pages');
const settings = () => import('@/features/settings/pages');

const aboutQuestions = [
  page('questions', questions, 'QuestionsPage'),
  page('questions/pages/:subpageId', questions, 'QuestionsPage'),
  page('questions/:questionId', questions, 'QuestionPage'),
  page('questions/:questionId/attempts/:attemptId', questions, 'AttemptPage'),
  page('revision', revision, 'RevisionPage'),
  page('revision/practice', revision, 'PracticePage'),
];

const aboutConnections = [
  page('boards', boards, 'BoardsPage'),
  page('boards/pages/:subpageId', boards, 'BoardsPage'),
  page('boards/:boardId', boards, 'BoardPage'),
  page('explore/:centerId', exploration, 'ExplorePage'),
  page('topics/:topicId/:tab?', revision, 'TopicPage'),
];

const pages = [
  { index: true, element: <Navigate to={START_PAGE.path} replace /> },
  page('knowledge', knowledge, 'KnowledgePage'),
  page('knowledge/pages/:subpageId', knowledge, 'KnowledgePage'),
  page('concepts/:conceptId', knowledge, 'ConceptPage'),
  page('templates/:templateId', knowledge, 'TemplatePage'),
  page('trash', history, 'TrashPage'),
  page('ai-activity', aiActivity, 'AiActivityPage'),
  page('ai-activity/:jobId', aiActivity, 'AiJobPage'),
  page('settings/:section?/:itemId?', settings, 'SettingsPage'),
  ...(IS_WIKI ? [page('topics/:topicId/:tab?', knowledge, 'WikiTag')] : aboutConnections),
  ...(HAS_QUESTIONS ? aboutQuestions : []),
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
      children: [...pages, { path: '*', element: <RouteError notFound /> }],
    },
  ],
  { basename: PAGES_BASE },
);

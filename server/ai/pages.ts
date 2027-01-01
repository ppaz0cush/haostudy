import { splitPath, type Id } from '@/domain';

interface Page {
  title: string;
  /** What the user sees there, and how an AI gets the same. */
  shows: string;
}

/** Every page of the app, with its path in src/app/router.tsx. A test compares both (src/app/ai-pages.test.tsx). */
export const PAGES: Readonly<Record<string, Page>> = {
  knowledge: {
    title: 'Knowledge',
    shows:
      'A table of all concepts, and the subpages that the user has made for them. list_records has both: `kind` concepts and subpages',
  },
  'knowledge/pages/:subpageId': { title: 'Subpage', shows: 'The concepts that were put on it' },
  'concepts/:conceptId': { title: 'Concept', shows: 'The concept with its text and connections' },
  questions: {
    title: 'Questions',
    shows:
      'A table of all questions, and the subpages that the user has made for them. list_records has both: `kind` questions and subpages',
  },
  'questions/pages/:subpageId': { title: 'Subpage', shows: 'The questions that were put on it' },
  'questions/:questionId': { title: 'Question', shows: 'The question with its answer' },
  'questions/:questionId/attempts/:attemptId': {
    title: 'Attempt',
    shows: 'What the user has written when he answered the question from memory',
  },
  boards: {
    title: 'Boards',
    shows:
      'All boards, and the subpages that the user has made for them. list_records has both: `kind` boards and subpages',
  },
  'boards/pages/:subpageId': { title: 'Subpage', shows: 'The boards that were put on it' },
  'boards/:boardId': {
    title: 'Board',
    shows: 'The board. `focus` in the address is the concept that it points to',
  },
  'explore/:centerId': {
    title: 'Explore',
    shows:
      'A picture of what is around it. get_graph has the same: `of` is its id, and `depth` and `direction` are as in the address',
  },
  'topics/:topicId/:tab?': {
    title: 'Topic',
    shows:
      'Its fundamentals, a graph of its concepts, its questions and its concepts, each in a tab. list_records with `topicIds` has all of its questions, concepts and boards',
  },
  revision: {
    title: 'Revision',
    shows:
      'What is due: the questions that need practice, and how well the user knows each topic. list_records with `kind` questions, `needsPractice` and `sort` practice has the questions, get_overview the topics',
  },
  'revision/practice': {
    title: 'Practice',
    shows:
      'One question after the other, for the user to answer from memory. list_records with `kind` questions, `needsPractice` and `sort` practice has them in the same order',
  },
  trash: { title: 'Trash', shows: 'What was deleted. list_trash has it' },
  'ai-activity': {
    title: 'AI activity',
    shows:
      'What AIs and programs have changed, with a way to undo each job. list_ai_activity has it. `actor` and `record` in the address are as there',
  },
  'ai-activity/:jobId': {
    title: 'AI activity',
    shows: 'One job with everything in it. list_ai_activity with `job` has the same',
  },
  'templates/:templateId': {
    title: 'Template',
    shows: 'A template with its text and topics, written like any text. fetch has the same',
  },
  'settings/:section?/:itemId?': { title: 'Settings', shows: 'See SETTINGS' },
};

/** The sections of the settings, by what stands in the address. The same test compares them. */
export const SETTINGS = {
  'how-it-works': {
    title: 'How it works',
    shows:
      'In Tech and Life: what everything in the app is called and what it does, in simple words for the user. No tool has it',
  },
  appearance: { title: 'Appearance', shows: 'How the app looks and behaves. get_settings has it' },
  topics: { title: 'Topics', shows: 'All topics. list_records has them: `kind` topics' },
  fields: { title: 'Fields', shows: 'In Tech and Life: the types of concepts, and the fields that the user has made' },
  templates: {
    title: 'Templates',
    shows: 'What texts can start with. list_records has them: `kind` templates',
  },
  search: {
    title: 'Search',
    shows: 'The templates of the search, which are filters with a name. get_settings has them',
  },
  relationships: {
    title: 'Connections',
    shows: 'All kinds of connection. list_records has them: `kind` connection_kinds',
  },
  data: {
    title: 'Data and backup',
    shows:
      'How much space is used, and when the last backup was made: get_settings has it. Only the user can download a backup or replace his data with one',
  },
  updates: { title: 'Updates', shows: 'Which version of the app runs. No tool has it' },
  account: {
    title: 'Account',
    shows: 'The password, and where the user is signed in. Only the user can see and change it',
  },
  ai: {
    title: 'AI access',
    shows:
      'The AIs and programs that may use HaoStudy, and whether they may change something. Only the user can see and change it',
  },
  shortcuts: { title: 'Shortcuts', shows: 'The keys that the app understands. No tool has them' },
  developer: {
    title: 'Developer',
    shows: 'What helps to find mistakes in the app. Nothing of it is knowledge, and no tool has it',
  },
} satisfies Record<string, Page>;

export interface Address {
  /** Of what it is about. Null for a page about many things. */
  id: Id | null;
  /** The passage in its text that it leads to. */
  blockId: Id | null;
  /** The page that it opens. Null when it is only an id. */
  page: (Page & { path: string }) | null;
}

/** Understands what somebody has copied from the app, an id, or how a text names a file. Null: it leads nowhere. */
export function readAddress(given: string, origin: string): Address | null {
  const text = given.trim();
  if (!text.includes('/')) {
    // A text has "attachment:att_1" for an image and "drawing:drw_1".
    const [id, block] = text.replace(/^(attachment|drawing):/, '').split('#');
    return id ? { id, blockId: block || null, page: null } : null;
  }
  const url = URL.parse(text, `${origin}/`);
  if (!url) return null;
  // The same path is the same page in every workspace. An address that names none of them is from before the main one had /main, or was written by hand.
  const { inside: path } = splitPath(url.pathname);
  const parts = path.split('/').filter(Boolean).map(decoded);
  if (parts.length === 0) parts.push('knowledge');
  // What answers have for the content of a file: /api/v1/files/<id>/content
  if (parts[0] === 'api') return parts[3] ? { id: parts[3], blockId: null, page: null } : null;
  const found = findPage(parts);
  if (!found) return null;
  const page = { ...found.page, path };
  const [panel, inPanel, ...block] = url.searchParams.get('peek')?.split(':') ?? [];
  if (inPanel && (panel === 'concept' || panel === 'question')) {
    return { id: inPanel, blockId: block.join(':') || null, page };
  }
  if (!found.id && url.origin !== new URL(origin).origin) return null;
  return { id: found.id, blockId: decoded(url.hash.slice(1)) || null, page };
}

function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** Not what every object has, such as "constructor". */
const settingsPage = (name = 'appearance'): Page | undefined =>
  Object.hasOwn(SETTINGS, name) ? SETTINGS[name as keyof typeof SETTINGS] : undefined;

function findPage(parts: readonly string[]): { page: Page; id: Id | null } | null {
  for (const [path, page] of Object.entries(PAGES)) {
    const names = path.split('/');
    const fits = names.every((name, index) =>
      name.startsWith(':')
        ? parts[index] !== undefined || name.endsWith('?')
        : name === parts[index],
    );
    if (!fits || parts.length > names.length) continue;
    // The last one is what the page is about: the attempt, and not its question.
    const id = names.findLastIndex((name, index) => /Id\??$/.test(name) && parts[index]);
    return {
      page: (parts[0] === 'settings' && settingsPage(parts[1])) || page,
      id: parts[id] ?? null,
    };
  }
  return null;
}

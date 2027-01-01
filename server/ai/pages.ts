import { splitPath, type Id } from '@/domain';

interface Page {
  title: string;
  /** What the user sees there, and how an AI gets the same. */
  shows: string;
}

/** Every page of the app, with its path in src/app/router.tsx. A test compares both (src/app/ai-pages.test.tsx). */
export const PAGES: Readonly<Record<string, Page>> = {
  'folders/:folderId': {
    title: 'Folder',
    shows:
      'A folder with its table views as tabs. `view` in the address is the one that is open. fetch with the id of a table view has its filter, and list_records with `tableViewId` the concepts that it shows',
  },
  'concepts/:conceptId': {
    title: 'Concept',
    shows:
      'The page of a concept with its fields and lines. `drawing` in the address is one of its drawings in full',
  },
  'explore/:centerId': {
    title: 'Explore',
    shows:
      'A picture of what is around a concept. get_graph has the same: `of` is its id, and `depth` and `direction` are as in the address',
  },
  practice: {
    title: 'Practice',
    shows:
      'What he is practicing at this moment, one concept after the other. Only his browser knows that. What is due: list_records with `due`',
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
  'settings/:section?/:itemId?': { title: 'Settings', shows: 'See SETTINGS' },
};

/** What an address without a page opens. */
const START: Page = {
  title: 'Start',
  shows: 'The folder that he had open last. get_overview has all folders with their table views',
};

/** The sections of the settings, by what stands in the address. The same test compares them. */
export const SETTINGS = {
  'how-it-works': {
    title: 'How it works',
    shows:
      'What the user looks up when he has forgotten it: the words of the app, signs, rules, and how something is done. No tool has it',
  },
  appearance: { title: 'Appearance', shows: 'How the app looks and behaves. get_settings has it' },
  topics: { title: 'Topics', shows: 'The tree of topics. list_records has it: `kind` topics' },
  fields: {
    title: 'Fields',
    shows:
      'The types of concepts, and the fields that the user has made. list_records has them: `kind` fields',
  },
  relationships: {
    title: 'Lines',
    shows: 'All kinds of line. list_records has them: `kind` line_kinds',
  },
  data: {
    title: 'Data and backup',
    shows:
      'How much space is used, and when the last backup was made: get_settings has it. Only the user can download a backup or replace his data with one',
  },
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
  // The same path is the same page in every workspace. An address that names none of them was written by hand, or is from a text.
  const { inside: path } = splitPath(url.pathname);
  const parts = path.split('/').filter(Boolean).map(decoded);
  // What answers have for the content of a file: /api/v1/files/<id>/content
  if (parts[0] === 'api') return parts[3] ? { id: parts[3], blockId: null, page: null } : null;
  const found = parts.length === 0 ? { page: START, id: null } : findPage(parts);
  if (!found) return null;
  const page = { ...found.page, path };
  const [panel, inPanel, ...block] = url.searchParams.get('peek')?.split(':') ?? [];
  if (inPanel && panel === 'concept') {
    return { id: inPanel, blockId: block.join(':') || null, page };
  }
  // A drawing in full, or a table view in its folder: that is what he looks at.
  const inside = url.searchParams.get('drawing') ?? url.searchParams.get('view');
  if (found.id && inside) return { id: inside, blockId: null, page };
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
    // The last one is what the page is about.
    const id = names.findLastIndex((name, index) => /Id\??$/.test(name) && parts[index]);
    return {
      page: (parts[0] === 'settings' && settingsPage(parts[1])) || page,
      id: parts[id] ?? null,
    };
  }
  return null;
}

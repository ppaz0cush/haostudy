import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { SPACES } from '@/domain';
import { peekHref, routes, type PeekTarget, type SettingsSection } from '@/navigation';
import { PATHS } from '../../server/ai/addresses';
import { PAGES, readAddress, SETTINGS } from '../../server/ai/pages';
import { AS_PLANNED, compareWithPlan } from '../../tests/not-yet';
import { pagesOf } from './router';

/** Whatever the user can open, an AI knows: he can copy the address, and give it to an AI. */

const ORIGIN = 'http://localhost';
const ID = 'x_1';

/** The compiler asks for a new one: say in SETTINGS (server/ai/pages.ts) what it shows. */
const SECTIONS: Record<SettingsSection, { title: string }> = SETTINGS;

/** An address of each kind. The compiler asks for a new one here as well. */
const ADDRESSES: Record<keyof typeof routes, string> = {
  knowledge: routes.knowledge,
  questions: routes.questions,
  boards: routes.boards,
  revision: routes.revision,
  revisionPractice: routes.revisionPractice,
  start: routes.start,
  folder: routes.folder(ID, 'tbv_1'),
  practice: routes.practice,
  trash: routes.trash,
  aiActivity: routes.aiActivity({ actor: 'AI: Claude' }),
  aiJob: routes.aiJob(ID),
  settings: routes.settings(),
  subpage: routes.subpage({ scope: 'boards', id: ID }),
  concept: routes.concept(ID, 'b:1'),
  question: routes.question(ID, 'b:1'),
  attempt: routes.attempt('qst_1', ID),
  board: routes.board(ID, 'cpt_1'),
  explore: routes.explore(ID, { depth: 2, labels: ['ví dụ'] }),
  topic: routes.topic(ID, 'graph'),
  template: routes.template(ID, 'b:1'),
};

const pathsIn = (all: readonly RouteObject[]): string[] =>
  all.flatMap(({ path, children = [] }) => [...(path ? [path] : []), ...pathsIn(children)]);

describe('an AI', () => {
  it('knows every page', () => {
    const known = Object.keys(PAGES);
    const pages = new Set(SPACES.flatMap((space) => pathsIn(pagesOf(space))));
    expect(
      known.filter((path) => !pages.has(path)),
      'These pages do not exist any more. Take them away in PAGES (server/ai/pages.ts)',
    ).toEqual([]);
    expect(
      compareWithPlan(
        'pages',
        [...pages].filter((path) => !known.includes(path)),
      ),
      `Say in PAGES (server/ai/pages.ts) what each page shows, and which tool has the same.
If no tool has it, make one first: an AI can do whatever the user can do. server/ai/README.md says how`,
    ).toEqual(AS_PLANNED);
  });

  it('understands every address that the user can copy', () => {
    const unknown: string[] = [];
    for (const [name, address] of Object.entries(ADDRESSES)) {
      const understood = readAddress(ORIGIN + address, ORIGIN);
      // Without a page in the address, it is the first one of Main. That of Tech and Life is another one.
      const isTakenForMain =
        name === 'start' && readAddress(`${ORIGIN}/tech`, ORIGIN)?.page?.title === 'Knowledge';
      if (!understood || isTakenForMain) unknown.push(name);
      else {
        expect(understood, name).toMatchObject({
          id: address.includes(ID) ? ID : null,
          blockId: address.includes('#') ? 'b:1' : null,
          page: { path: address.split(/[?#]/)[0] },
        });
      }
    }
    expect(compareWithPlan('addresses', unknown)).toEqual(AS_PLANNED);
    for (const [section, { title }] of Object.entries(SECTIONS)) {
      const address = routes.settings(section as SettingsSection);
      expect(readAddress(address, ORIGIN)?.page?.title).toBe(title);
    }
    for (const type of ['concept', 'question'] satisfies PeekTarget['type'][]) {
      expect(readAddress(`/boards?peek=${type}:${ID}:b:1`, ORIGIN)).toMatchObject({
        id: ID,
        blockId: 'b:1',
      });
    }
  });

  it('gives the user addresses that exist', () => {
    expect([
      PATHS.concept(ID),
      PATHS.question(ID),
      PATHS.attempt('qst_1', ID),
      PATHS.board(ID),
      PATHS.template(ID),
      PATHS.subpage('questions', ID),
      PATHS.main('concepts'),
      `${PATHS.topic(ID)}/fundamentals`,
    ]).toEqual([
      peekHref({ type: 'concept', id: ID }),
      peekHref({ type: 'question', id: ID }),
      routes.attempt('qst_1', ID),
      routes.board(ID),
      routes.template(ID),
      routes.subpage({ scope: 'questions', id: ID }),
      routes.knowledge,
      routes.topic(ID),
    ]);
  });
});

/** What a browser remembers on its own, so that no server and no AI knows it. */
const ONLY_IN_THIS_BROWSER: Readonly<Record<string, string>> = {
  shell: 'How wide the sidebar is, and what is open in it',
  simulation: 'For trying out what happens without a connection',
  'board-viewports': 'Where the user has scrolled to on each board',
  'last-connection': 'What the form for a new connection begins with',
  'concept-panel': 'Which tab of a concept was open the last time',
  'attempt-clock': 'The clock of an answer that he is writing',
  'practice-session': 'Which question of today comes next. What he has rated is on the server',
  'practice-options': 'What the form for a new practice begins with',
  'new-record-defaults':
    'What new records begin with. The user decided to keep it in the browser; AIs say what they want',
  reader: 'How a text is laid out on its page, and what is folded in it',
  'copied-notes': 'What the boxes are about that he has copied, until he pastes them',
  'diagram-figures': 'Which layer of a diagram he looks at within a text, and which are folded',
  'layer-views': 'Where the user has scrolled to on each layer of a diagram',
  'table-${name}': 'What he is just looking for in a table. A view that he saves is on the server',
};

it('what only one browser knows is nothing that an AI would need', () => {
  const sources = Object.entries(
    import.meta.glob<string>('/src/**/*.{ts,tsx}', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  ).filter(([path]) => !path.includes('.test.'));
  const stores = sources.flatMap(([, text]) =>
    [...text.matchAll(/= createPersistedStore\b.*?\(\s*(['`])(.+?)\1/gs)].map((call) => call[2]!),
  );
  // Those are on the server, and get_settings has them.
  const shared = ['preferences', 'last-backup', 'search-templates'];
  expect(
    stores.toSorted(),
    `The app remembers something new in this browser only. If it is a choice of the user, make it a preference (src/domain/preferences.ts): then it is the same on all his computers, and AIs know it.
If it only is how he left the screen, write that down here`,
  ).toEqual([...shared, ...Object.keys(ONLY_IN_THIS_BROWSER)].toSorted());
});

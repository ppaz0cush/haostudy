import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { SPACES } from '@/domain';
import { peekHref, routes, type SettingsSection } from '@/navigation';
import { toRenderPage } from '@/shared/config/space';
import { addressOfRenderPage, PATHS, renderPageAt } from '../../server/ai/addresses';
import { PAGES, readAddress, SETTINGS } from '../../server/ai/pages';
import { pagesOf } from './router';

/** Whatever the user can open, an AI knows: he can copy the address, and give it to an AI. */

const ORIGIN = 'http://localhost';
const ID = 'x_1';

/** The compiler asks for a new one: say in SETTINGS (server/ai/pages.ts) what it shows. */
const SECTIONS: Record<SettingsSection, { title: string }> = SETTINGS;

/** An address of each kind. The compiler asks for a new one here as well. */
const ADDRESSES: Record<keyof typeof routes, string> = {
  start: routes.start,
  folder: routes.folder(ID),
  practice: routes.practice,
  concept: routes.concept(ID, 'b:1'),
  explore: routes.explore(ID, { depth: 2, labels: ['ví dụ'] }),
  trash: routes.trash,
  aiActivity: routes.aiActivity({ actor: 'AI: Claude' }),
  aiJob: routes.aiJob(ID),
  settings: routes.settings(),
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
      [...pages].filter((path) => !known.includes(path)),
      `Say in PAGES (server/ai/pages.ts) what each page shows, and which tool has the same.
If no tool has it, make one first: an AI can do whatever the user can do. server/ai/README.md says how`,
    ).toEqual([]);
  });

  it('understands every address that the user can copy', () => {
    for (const [name, address] of Object.entries(ADDRESSES)) {
      expect(readAddress(ORIGIN + address, ORIGIN), name).toMatchObject({
        id: address.includes(ID) ? ID : null,
        blockId: address.includes('#') ? 'b:1' : null,
        page: { path: address.split(/[?#]/)[0] },
      });
    }
    // What he looks at is the drawing or the table view, not the page around it.
    for (const address of [
      routes.concept('cpt_1', undefined, { drawingId: ID }),
      routes.folder('fol_1', ID),
      peekHref({ type: 'concept', id: ID }),
    ]) {
      expect(readAddress(ORIGIN + address, ORIGIN)?.id, address).toBe(ID);
    }
    for (const [section, { title }] of Object.entries(SECTIONS)) {
      const address = routes.settings(section as SettingsSection);
      expect(readAddress(address, ORIGIN)?.page?.title).toBe(title);
    }
  });

  it('gives the user addresses that exist', () => {
    expect([
      PATHS.concept(ID),
      PATHS.drawing('cpt_1', ID),
      PATHS.folder(ID),
      PATHS.tableView({ folderId: 'fol_1', id: ID }),
      PATHS.topic(),
      PATHS.field(),
      PATHS.lineKind(),
      PATHS.trash,
    ]).toEqual([
      routes.concept(ID),
      routes.concept('cpt_1', undefined, { drawingId: ID }),
      routes.folder(ID),
      routes.folder('fol_1', ID),
      routes.settings('topics'),
      routes.settings('fields'),
      routes.settings('relationships'),
      routes.trash,
    ]);
    expect(addressOfRenderPage(ORIGIN, 'kafka-ack')).toBe(ORIGIN + toRenderPage('kafka-ack'));
  });

  it('finds a page of Render by whatever he has copied', () => {
    const copied = [
      'pag_0a1b2c3d4e5f',
      'kafka-ack',
      'https://render.example.workers.dev/kafka-ack.html#part',
      ORIGIN + toRenderPage('kafka-ack#part'),
    ];
    expect(copied.map(renderPageAt)).toEqual([copied[0], 'kafka-ack', 'kafka-ack', 'kafka-ack']);
  });
});

/** What a browser remembers on its own, so that no server and no AI knows it. */
const ONLY_IN_THIS_BROWSER: Readonly<Record<string, string>> = {
  shell: 'How wide the sidebar is, and what is open in it',
  folders: 'Which folders are open, and which table view was open last in each',
  'folded-sections': 'Which parts of a page he has folded',
  'drawing-viewports': 'Where the user has scrolled to in each drawing',
  'last-line': 'What the next line in a drawing begins with',
  'last-line-on-page': 'What the next line on the page of a concept begins with',
  practice: 'Which concept comes next. What he has rated is on the server',
  reader: 'What stands beside a text, and where he has divided the page',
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
  const shared = ['preferences', 'backup'];
  expect(
    stores.toSorted(),
    `The app remembers something new in this browser only. If it is a choice of the user, make it a preference (src/domain/preferences.ts): then it is the same on all his computers, and AIs know it.
If it only is how he left the screen, write that down here`,
  ).toEqual([...shared, ...Object.keys(ONLY_IN_THIS_BROWSER)].toSorted());
});

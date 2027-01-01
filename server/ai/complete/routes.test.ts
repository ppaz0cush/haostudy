import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { API_PATH } from '@/contract';
import * as operations from '@/domain/operations';
import { createApp } from '../../app';
import { createSession } from '../../auth/sessions';
import { createClient } from '../../testing/client';
import { isForTheApp, readApi, type Api } from '../../testing/openapi';
import { describeTool } from '../describe';
import { LIST_KINDS, LISTS } from '../lists';
import { TOOLS } from '../tools';
import { AS_PLANNED, compareWithPlan } from '../../../tests/not-yet';
import {
  FINDS,
  FOR_OPEN_TABS,
  NO_INPUT,
  ONLY_THE_APP,
  ONLY_THE_USER,
  OPERATIONS,
} from './exceptions';

let api: Api;
let known: string[];
beforeAll(async () => {
  api = await readApi();
  known = api.all.map(({ route }) => route);
});

const COVERED: readonly string[] = TOOLS.flatMap(({ covers }) => covers);
const EXCEPTIONS: readonly string[] = [...ONLY_THE_USER, ...ONLY_THE_APP];
const toolsWith = (route: string) =>
  TOOLS.filter(({ covers }) => (covers as readonly string[]).includes(route));

describe('every route of the API', () => {
  it('has a tool, or a reason why not', () => {
    expect(
      compareWithPlan(
        'routes',
        known.filter((route) => !COVERED.includes(route) && !EXCEPTIONS.includes(route)),
      ),
      `An AI cannot do what these routes do. Let a tool do it (server/ai/tools), and name the route in its \`covers\`.
Only if an AI must not do it, or if it is nothing that the user would ever ask for, name it in server/ai/complete/exceptions.ts`,
    ).toEqual(AS_PLANNED);
  });

  it('stands in one place only, and exists', () => {
    expect(
      [...COVERED, ...EXCEPTIONS].filter((route) => !known.includes(route)),
      'The API does not have these routes any more. Take them away',
    ).toEqual([]);
    expect(
      EXCEPTIONS.filter((route, at) => COVERED.includes(route) || EXCEPTIONS.indexOf(route) !== at),
      'These have a tool, or stand there twice. Take them away in server/ai/complete/exceptions.ts',
    ).toEqual([]);
  });

  it('is not changed by a tool that says that it only reads', () => {
    const wrong = TOOLS.filter(({ effect }) => effect === 'reads').flatMap(({ covers }) =>
      covers.filter((route) => !route.startsWith('GET ')),
    );
    expect(wrong, 'Let another tool do it, with the right `effect`').toEqual([]);
  });

  it('is in the description of the API, where this test looks for it', () => {
    const routes = createApp()
      .routes.filter(({ method, path }) => method !== 'ALL' && path.startsWith(`${API_PATH}/`))
      .map(({ method, path }) => `${method} ${path.slice(API_PATH.length)}`)
      .map((route) => route.replaceAll(/:(\w+)/g, '{$1}'));
    expect(
      routes.filter(
        (route) =>
          route !== 'GET /openapi.json' && !FOR_OPEN_TABS.includes(route) && !known.includes(route),
      ),
      'Make these routes with `createRoute`, like all others',
    ).toEqual([]);
  });

  it('is only an exception for the reason that stands there', async () => {
    const { token } = await createSession(env.DB, 'key', 'Writer', 'write');
    const { send } = createClient({ key: token });
    const allowed: string[] = [];
    for (const route of ONLY_THE_USER) {
      const [method = '', path = ''] = route.replaceAll(/\{\w+\}/g, 'x').split(' ');
      const { status } = await send(method, path, method === 'GET' ? undefined : {});
      if (status !== 403) allowed.push(`${route}: ${status}`);
    }
    expect(
      allowed,
      'ONLY_THE_USER says that only he may do this, but the server does not refuse it to an AI. Refuse it (server/auth/access.ts), or make a tool',
    ).toEqual([]);

    const forTheApp = api.all.filter(isForTheApp).map(({ route }) => route);
    expect(
      ONLY_THE_APP.filter((route) => !forTheApp.includes(route)),
      'ONLY_THE_APP is for signing in, synchronizing and backups. This is something else, so it needs a tool',
    ).toEqual([]);
  });

  it('can be asked by its tool for all that it understands', () => {
    const missing = api.all.flatMap((operation) => {
      const { route } = operation;
      const tools = toolsWith(route);
      const inputs = new Set(tools.flatMap((tool) => api.namesIn(describeTool(tool).inputSchema)));
      return (tools.length > 0 ? api.inputsOf(operation) : [])
        .filter((name) => !inputs.has(name) && !(`${route} ${name}` in NO_INPUT))
        .map((name) => `${route} ${name}: not in ${tools.map((tool) => tool.name).join()}`);
    });
    expect(
      compareWithPlan('inputs', missing),
      'Give the tool an input with the same name, or write in NO_INPUT (server/ai/complete/exceptions.ts) why an AI does not need it',
    ).toEqual(AS_PLANNED);
  });

  it('has a list with the same filters', () => {
    const { covers } = TOOLS.find(({ name }) => name === 'list_records')!;
    const missing = LIST_KINDS.flatMap((kind) => {
      const route = covers.find((one) => one.endsWith(`/${kind.replace('_', '-')}`));
      const operation = api.all.find((one) => one.route === route);
      return (operation ? api.inputsOf(operation) : [])
        .filter((name) => !LISTS[kind].filters.includes(name))
        .map((name) => `${kind}: ${name}`);
    });
    expect(
      compareWithPlan('filters', missing),
      'Let the list have these filters as well (server/ai/lists.ts)',
    ).toEqual(AS_PLANNED);
  });
});

it('every operation of the app has a route that does the same, or a reason why not', () => {
  const names = Object.keys(operations);
  expect(
    compareWithPlan(
      'operations',
      names.filter((name) => !(name in OPERATIONS)),
    ),
    `The app can do this, and nobody has said how an AI does it. Give the API a route that does the same (docs/api.md), and name it in OPERATIONS (server/ai/complete/exceptions.ts).
If it changes nothing by itself, or if an AI must not do it, write the reason there instead`,
  ).toEqual(AS_PLANNED);
  expect(
    Object.keys(OPERATIONS).filter((name) => !names.includes(name)),
    'These operations do not exist any more. Take them away in OPERATIONS (server/ai/complete/exceptions.ts)',
  ).toEqual([]);
  expect(
    Object.values(OPERATIONS).filter((how) => /^[A-Z]+ \//.test(how) && !known.includes(how)),
    'OPERATIONS (server/ai/complete/exceptions.ts) names routes that the API does not have',
  ).toEqual([]);
  expect(
    Object.entries(operations)
      .filter(([name]) => OPERATIONS[name] === FINDS)
      .filter(([, operation]) => /\.(put|update|remove)\(/.test(String(operation)))
      .map(([name]) => name),
    'OPERATIONS (server/ai/complete/exceptions.ts) says that these change nothing, and they do. Name the route that does the same',
  ).toEqual([]);
});

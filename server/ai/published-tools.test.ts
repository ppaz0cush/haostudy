import { expect, it } from 'vitest';
import { readToolList } from '../testing/ai';
import published from './published-tools.json';

interface Schema {
  /** Several, when it can also be null. */
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  anyOf?: Schema[];
  enum?: string[];
}
interface Input {
  type: string;
  isRequired?: boolean;
  values?: string;
}
type Inputs = Record<string, Input>;

const typeOf = ({ type = 'any', items, anyOf }: Schema): string => {
  if (anyOf) return anyOf.map(typeOf).join(' ');
  return items ? `${typeOf(items)}[]` : [type].flat().join(' ');
};
const valuesOf = ({ enum: values = [], items, anyOf = [] }: Schema): string[] => [
  ...values,
  ...(items ? valuesOf(items) : []),
  ...anyOf.flatMap(valuesOf),
];

/** Also those of the items of a list, as "concepts[].title". */
const inputsOf = ({ properties = {}, required = [] }: Schema, before = ''): [string, Input][] =>
  Object.entries(properties).flatMap(([name, schema]) => {
    const values = valuesOf(schema).join(' ');
    return [
      [
        before + name,
        {
          type: typeOf(schema),
          ...(required.includes(name) && { isRequired: true }),
          ...(values && { values }),
        },
      ],
      ...inputsOf(schema.items ?? {}, `${before}${name}[].`),
    ];
  });

/** What an AI cannot do any more as it has learned it. */
function brokenIn(name: string, before: Inputs, now: Inputs | undefined): string[] {
  if (!now) return [`${name} is gone`];
  const lost = (was = '', is = '') => was.split(' ').filter((one) => !is.split(' ').includes(one));
  return [
    ...Object.entries(before).flatMap(([input, was]) => {
      const is = now[input];
      if (!is) return [`${name}: \`${input}\` is gone`];
      const less = [...lost(was.type, is.type), ...(was.values ? lost(was.values, is.values) : [])];
      return less.map((one) => `${name}: \`${input}\` cannot be ${one} any more`);
    }),
    ...Object.entries(now)
      .filter(([input, { isRequired }]) => isRequired && !before[input]?.isRequired)
      .map(([input]) => `${name}: \`${input}\` is required now`),
  ];
}

it('what an AI has seen once still works', async () => {
  const { tools } = await readToolList();
  const now: Record<string, Inputs> = Object.fromEntries(
    tools.map(({ name, inputSchema }) => [
      name,
      Object.fromEntries(inputsOf(inputSchema as Schema)),
    ]),
  );
  expect(
    Object.entries(published).flatMap(([name, before]) => brokenIn(name, before, now[name])),
    `ChatGPT and others keep the list of tools as it was when the user connected them, and would now get errors. Keep the names and inputs, and let new inputs be optional.
Only if this was never on the website, or if the user has decided that AIs do it no longer: delete the tool in server/ai/published-tools.json, and write it again with \`npx vitest run --project server server/ai/published -u\`. What he has decided, server/ai/tools/gone.ts tells those who still ask for it`,
  ).toEqual([]);
  await expect(
    `${JSON.stringify(now, null, 2)}\n`,
    `There is something new for AIs. That is fine, and from now on it has to stay. Write it down with \`npx vitest run --project server server/ai/published -u\``,
  ).toMatchFileSnapshot('./published-tools.json');
});

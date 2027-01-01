import { beforeEach, expect, it } from 'vitest';
import { createFields } from './fields';
import { createMemory, type Texts } from './memory';
import { createLocalStorage } from './storage';

/**
 * How fields are found again. What he does himself is in `tests/e2e/remembering.spec.ts`, because only a real browser can tell a click of his from one of a script.
 */

const HTML = 'new';
type Filled = [name: [kind: string, id: string, label: string, section: string, count?: number], value: unknown, more?: { html?: string; keptIn?: string }]; // prettier-ignore
const remembered = (...filled: Filled[]): Texts =>
  Object.fromEntries(
    filled.map(([[kind, id, label, section, count = 0], value, more]) => [
      `f:${[kind, id, label, section, count].join('\n')}`,
      JSON.stringify({ value, html: HTML, ...more }),
    ]),
  );

function open(body: string, texts: Texts, read: string[] = []) {
  document.body.innerHTML = body;
  const memory = createMemory(texts, () => {});
  const local = createLocalStorage(memory);
  for (const name of read) local.storage.getItem(name);
  createFields(memory, { html: HTML, local }).start();
  return memory;
}
const ticked = () =>
  Array.from(document.querySelectorAll<HTMLInputElement>('input:checked'), (box) => box.id);
const box = (id: string, words: string) =>
  `<label><input type="checkbox" id="${id}"> ${words}</label>`;

beforeEach(() => (document.body.innerHTML = ''));

it('with the same words in a page that was made again, whatever its number is now', () => {
  const before = { html: 'old' };
  const memory = open(
    `<h2>Week 1</h2>${box('s1', 'Why a log?')}${box('s2', 'Partitions')}${box('s3', 'Consumer groups!')}
     <h2>Week 9</h2>${box('s4', 'Exactly once')}`,
    remembered(
      [['checkbox', 's1', 'partitions', 'week 1'], true, before],
      [['checkbox', 's2', 'consumer groups', 'week 1'], true, before],
      [['checkbox', 's3', 'exactly once', 'week 2'], true, before],
      [['checkbox', 's9', 'was taken out', 'week 2'], true, before],
    ),
  );
  expect(ticked()).toEqual(['s2', 's3', 's4']);
  // Each of them has its new name, and what is gone waits for a version that has it again.
  expect(memory.names('f:').map((name) => name.split('\n')[1])).toEqual(['s9', 's2', 's3', 's4']);
});

it('with the same id when its words are similar, and not when it is another step by now', () => {
  const before = { html: 'old' };
  open(
    `${box('a', 'Learn Java streams (2 hours)')}${box('b', 'Something else')}<textarea id="c"></textarea>`,
    remembered(
      [['checkbox', 'a', 'learn java streams', ''], true, before],
      [['checkbox', 'b', 'redis cluster', ''], true, before],
      [['text', 'c', '', ''], 'mine', before],
    ),
  );
  expect(ticked()).toEqual(['a']);
  expect(document.querySelector('textarea')!.value).toBe('mine');
});

it('not with the words of another one, as long as the page is the same', () => {
  const list = (week: string) => `<h2>${week}</h2>${box('', 'Done')}${box('', 'Done')}`;
  open(
    list('Week 1') + list('Week 2'),
    remembered(
      [['checkbox', '', 'done', 'week 2', 1], true],
      [['checkbox', '', 'done', 'week 3'], true],
    ),
  );
  const boxes = Array.from(document.querySelectorAll('input'), ({ checked }) => checked);
  expect(boxes).toEqual([false, false, false, true]);
});

it('also when a page gives them other ids each time', () => {
  const memory = open(
    `<h2>Week 1</h2>${box('x-771', 'Partitions')}${box('x-772', 'Offsets')}`,
    remembered([['checkbox', 'x-123', 'partitions', 'week 1'], true]),
  );
  expect(ticked()).toEqual(['x-771']);
  expect(memory.names('f:')).toEqual(['f:checkbox\nx-771\npartitions\nweek 1\n0']);
});

it('never passwords, files, and what he was looking for', () => {
  const given = remembered(
    [['text', 'p', 'password', ''], 'no'],
    [['text', 's', 'search topics', ''], 'no'],
    [['text', 't', 'goal', ''], 'yes'],
  );
  open(
    `<input type="password" id="p" aria-label="Password"><input type="file" id="f">
     <input id="s" placeholder="Search topics…"><input type="hidden" id="h" value="1"><input id="t" aria-label="Goal">`,
    given,
  );
  expect(Array.from(document.querySelectorAll('input'), ({ value }) => value)).toEqual([
    '',
    '',
    '',
    '1',
    'yes',
  ]);
});

it('leaves it to a page that keeps something itself, unless that is something else or nothing any more', () => {
  const plan = (texts: Texts, read: string[]) => {
    open(
      box('a', 'Partitions'),
      { ...remembered([['checkbox', 'a', 'partitions', ''], true, { keptIn: 'plan' }]), ...texts },
      read,
    );
    return new Promise<string[]>((resolve) => setTimeout(() => resolve(ticked()), 150));
  };
  return (async () => {
    // It was unticked there since.
    expect(await plan({ 'l:plan': '{}' }, ['plan'])).toEqual([]);
    // It has reset itself.
    expect(await plan({}, ['plan'])).toEqual([]);
    // A new version has another place for it, and does not ask for this one.
    expect(await plan({ 'l:plan': '{"a":true}' }, ['plan-v2'])).toEqual(['a']);
    // It only counts, and nothing has changed that since he has ticked this.
    expect(
      await plan({ 'l:plan': 'ab', 's:plan': `2.${(97 * 31 + 98).toString(36)}` }, ['plan']),
    ).toEqual(['a']);
  })();
});

it('gives up when a page refuses it, instead of going on for ever', async () => {
  let drawn = 0;
  const draw = () => {
    drawn++;
    document.body.innerHTML = box('a', 'Partitions');
    document.querySelector('input')!.addEventListener('click', draw);
  };
  draw();
  const body = document.body.innerHTML;
  open(body, remembered([['checkbox', 'a', 'partitions', ''], true]));
  document.querySelector('input')!.addEventListener('click', draw);
  draw();
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(drawn).toBeLessThan(10);
});

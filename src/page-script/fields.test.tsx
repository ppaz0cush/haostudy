import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFields } from './fields';
import { createMemory, type Texts } from './memory';
import { createLocalStorage } from './storage';

/** How fields are found again, and who decides what they say. With a real browser and whole pages: `tests/e2e/remembering.spec.ts`. */

const NEW = 'new';
const OLD = { html: 'old' };
type Filled = [
  name: [
    kind: string,
    id: string,
    label: string,
    section?: string,
    count?: number,
    context?: string,
  ],
  value: unknown,
  more?: { html?: string; keptIn?: string },
];
const remembered = (...filled: Filled[]): Texts =>
  Object.fromEntries(
    filled.map(([[kind, id, label, section = '', count = 0, context = ''], value, more]) => [
      `f:${[kind, id, label, section, context, count].join('\n')}`,
      JSON.stringify({ value, html: NEW, ...more }),
    ]),
  );

/** `run` is the script of the page, which gets its `localStorage`. */
function open(body: string, texts: Texts = {}, run: (storage: Storage) => void = () => {}) {
  document.body.innerHTML = body;
  const memory = createMemory(texts, () => {});
  const fields = createFields(memory, { html: NEW, isLooping: false, onFill: () => {} });
  const local = createLocalStorage(memory, fields.noteWrite);
  run(local.storage);
  fields.start(local);
  vi.advanceTimersByTime(3_000);
  return {
    memory,
    storage: local.storage,
    /** As if he had done it. */
    act: (target: Element, change: () => void) => {
      fields.noteAction(target);
      change();
      for (const delay of [0, 300, 1_200]) {
        vi.advanceTimersByTime(delay);
        fields.look();
      }
    },
    click(selector: string) {
      const target = document.querySelector<HTMLElement>(selector)!;
      this.act(target, () => target.click());
    },
    /** The ids and values of the fields that are remembered, and where the page keeps them. */
    filled: () =>
      Object.fromEntries(
        memory.names('f:').map((name) => {
          const { value, keptIn } = JSON.parse(memory.get(name)!) as { value: unknown; keptIn?: string }; // prettier-ignore
          return [name.split('\n')[1] || name.split('\n')[2], keptIn ? [value, keptIn] : value];
        }),
      ),
  };
}
const ticked = () =>
  Array.from(document.querySelectorAll<HTMLInputElement>('input:checked'), (one) => one.id);
const box = (id: string, words: string, more = '') =>
  `<label><input type="checkbox" id="${id}" ${more}> ${words}</label>`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  document.body.innerHTML = '';
});

describe('in a page that was made again', () => {
  it('the same words are the same step, whatever its number is now', () => {
    const { memory } = open(
      `<h2>Week 1</h2>${box('s1', 'Why a log?')}${box('s2', 'Partitions')}${box('s3', 'Consumer groups!')}
       <h2>Week 9 (2/7)</h2>${box('s4', 'Exactly once')}`,
      remembered(
        [['checkbox', 's1', 'partitions', 'week 1'], true, OLD],
        [['checkbox', 's2', 'consumer groups', 'week 1'], true, OLD],
        [['checkbox', 's3', 'exactly once', 'week 2'], true, OLD],
        [['checkbox', 's9', 'was taken out', 'week 2'], true, OLD],
      ),
    );
    expect(ticked()).toEqual(['s2', 's3', 's4']);
    // What is gone waits for a version that has it again.
    expect(new Set(memory.names('f:').map((name) => name.split('\n')[1]))).toEqual(new Set(['s2', 's3', 's4', 's9'])); // prettier-ignore
  });

  it('the same id only counts with similar words', () => {
    open(
      `${box('a', 'Learn Java streams (2 hours)')}${box('b', 'Something else')}${box('c', '')}<textarea id="d"></textarea>`,
      remembered(
        [['checkbox', 'a', 'learn java streams'], true, OLD],
        [['checkbox', 'b', 'redis cluster'], true, OLD],
        [['checkbox', 'c', ''], true, OLD],
        [['text', 'd', ''], 'mine', OLD],
      ),
    );
    expect(ticked()).toEqual(['a']);
    expect(document.querySelector('textarea')!.value).toBe('mine');
  });

  it('another word or number in it is another step', () => {
    open(
      box('c1', 'Read chapter 0') +
        box('h', '5 hard problems') +
        box('c2', 'Read chapter 1, again'),
      remembered(
        [['checkbox', 'c1', 'read chapter 1'], true, OLD],
        [['checkbox', 'h', '5 easy problems'], true, OLD],
      ),
    );
    expect(ticked()).toEqual([]);
  });

  it('“Solved” on many cards is found by the words of its card', () => {
    const card = (title: string, more = '') =>
      `<div><b>${title}</b> <i>Easy</i><div><label><input type="checkbox"> Solved</label> <label><input type="checkbox"> Review</label></div><textarea placeholder="Notes…">${more}</textarea></div>`; // prettier-ignore
    const page = open(['Two Sum', 'Valid Anagram', '3Sum'].map((title) => card(title)).join(''));
    const boxes = () => document.querySelectorAll<HTMLInputElement>('input');
    page.act(boxes()[2]!, () => boxes()[2]!.click());
    const notes = document.querySelectorAll('textarea')[1]!;
    page.act(notes, () => (notes.value = 'sort it'));
    const texts = Object.fromEntries(page.memory.names('f:').map((name) => [name, page.memory.get(name)!.replace('"new"', '"old"')])); // prettier-ignore
    const places = () =>
      Array.from(boxes()).flatMap(({ checked }, index) => (checked ? [index] : []));

    open(
      ['3Sum', 'Group Anagrams', 'Two Sum', 'Valid Anagram'].map((title) => card(title)).join(''),
      texts,
    );
    expect(places()).toEqual([6]);
    expect(Array.from(document.querySelectorAll('textarea'), ({ value }) => value)).toEqual(['', '', '', 'sort it']); // prettier-ignore

    // A filter of the page shows only one of them.
    const same = Object.fromEntries(Object.entries(texts).map(([name, text]) => [name, text.replace('"old"', '"new"')])); // prettier-ignore
    open(card('3Sum'), same);
    expect(places()).toEqual([]);
    open(card('Valid Anagram'), same);
    expect(places()).toEqual([0]);
  });

  it('what is there more than once is not guessed', () => {
    const list = (week: string) => `<h2>${week}</h2>${box('', 'Review')}${box('', 'Review')}`;
    open(
      list('Week 1') + list('Week 2'),
      remembered([['checkbox', '', 'review', 'week 2', 1], true, OLD]),
    );
    expect(document.querySelectorAll('input:checked')).toHaveLength(0);
  });

  it('a page that counts its steps does not tick others than he has', () => {
    // It has kept that the first two are done, and there is a new one in front by now.
    const draw = (storage: Storage) => {
      const done = JSON.parse(storage.getItem('done') ?? '[]') as number[];
      for (const index of done) document.querySelectorAll('input')[index]!.checked = true;
    };
    const kept = { html: 'old', keptIn: 'done' };
    const { filled } = open(
      `${box('s0', 'Why a log?')}${box('s1', 'Partitions')}${box('s2', 'Offsets')}${box('s3', 'Installed', 'checked')}`,
      {
        'l:done': '[0,1]',
        ...remembered(
          [['checkbox', 's0', 'partitions'], true, kept],
          [['checkbox', 's1', 'offsets'], true, kept],
        ),
      },
      draw,
    );
    expect(ticked()).toEqual(['s1', 's2', 's3']);
    expect(filled()).toMatchObject({ s1: [true, 'done'], s2: [true, 'done'] });
  });

  it('a page that begins anew each day is left alone', () => {
    open(
      box('run', 'Running') + box('read', 'Reading'),
      {
        'l:habits-2027-01-01': '{"run":true}',
        ...remembered([
          ['checkbox', 'run', 'running'],
          true,
          { html: 'old', keptIn: 'habits-2027-01-01' },
        ]),
      },
      (storage) => void storage.getItem('habits-2027-01-02'),
    );
    expect(ticked()).toEqual([]);
  });

  it('also when its switch for the night is on, and it keeps all days together', () => {
    const habits = (...boxes: string[]) =>
      open(
        boxes.join(''),
        {
          'l:habits': '{"day":"2027-01-01","done":["run"]}',
          ...remembered(
            [['checkbox', 'run', 'running'], true, { html: 'old', keptIn: 'habits' }],
            [['checkbox', 'dark', 'dark mode'], true, { html: 'old', keptIn: 'dark' }],
          ),
        },
        (storage) => {
          void storage.getItem('habits');
          void storage.getItem('dark');
          document.querySelector<HTMLInputElement>('[id^=dark]')!.checked = true;
        },
      );
    habits(box('dark', 'Dark mode'), box('run', 'Running'));
    expect(ticked()).toEqual(['dark']);
    habits(box('darker', 'Night'), box('run', 'Running'));
    expect(ticked()).toEqual(['darker']);
  });

  it('what it keeps in another place by now is filled in', () => {
    const { filled } = open(
      box('a', 'Partitions'),
      {
        'l:plan-v1': '{"a":true}',
        ...remembered([['checkbox', 'a', 'partitions'], true, { html: 'old', keptIn: 'plan-v1' }]),
      },
      (storage) => void storage.getItem('plan-v2'),
    );
    expect(ticked()).toEqual(['a']);
    expect(filled()).toEqual({ a: true });
  });
});

describe('in the same page', () => {
  it('only the exact name counts: the same words in another week are another step', () => {
    open(box('w1-0', 'Review notes'), remembered([['checkbox', 'w2-0', 'review notes'], true]));
    expect(ticked()).toEqual([]);
  });

  it('also with ids in which every part means something', () => {
    open(box('w1_read', 'Read'), remembered([['checkbox', 'w2_read', 'read'], true]));
    expect(ticked()).toEqual([]);
  });

  it('a step that moves to the end when it is done is still that step', () => {
    const steps = ['Pods', 'Services', 'Probes'];
    const done = new Set<string>();
    const draw = () => {
      document.body.innerHTML = steps
        .toSorted((a, b) => Number(done.has(a)) - Number(done.has(b)))
        .map(
          (step) => `<div><input type="checkbox" ${done.has(step) ? 'checked' : ''}> ${step}</div>`,
        )
        .join('');
    };
    const page = open('', {}, draw);
    page.act(document.querySelector('input')!, () => {
      done.add('Pods');
      draw();
    });
    expect(page.filled()).toEqual({ pods: true });
  });

  it('the cells of a table in which he can write are found by their line and column', () => {
    const cells = (rows: number) =>
      `<table><tr><th>Week</th><th>Goal</th></tr>${'<tr><td contenteditable></td><td contenteditable></td></tr>'.repeat(rows)}</table>`; // prettier-ignore
    const page = open(cells(3));
    const fill = (index: number, words: string) => {
      const cell = document.querySelectorAll('td')[index]!;
      page.act(cell, () => (cell.textContent = words));
    };
    fill(0, 'One');
    fill(3, 'Kafka');
    fill(5, 'Redis');
    const texts = Object.fromEntries(page.memory.names('f:').map((name) => [name, page.memory.get(name)!])); // prettier-ignore
    open(cells(3), texts);
    expect(Array.from(document.querySelectorAll('td'), ({ textContent }) => textContent)).toEqual(['One', '', '', 'Kafka', '', 'Redis']); // prettier-ignore
  });

  it('unless its ids are others each time', () => {
    const { memory } = open(
      `<h2>Week 1</h2>${box('x-77112345', 'Partitions')}${box('x-77212345', 'Offsets')}`,
      remembered([['checkbox', 'x-12312345', 'partitions', 'week 1'], true]),
    );
    expect(ticked()).toEqual(['x-77112345']);
    expect(memory.names('f:')).toEqual(['f:checkbox\nx-77112345\npartitions\nweek 1\n\n0']);
  });

  it('never passwords, files, sums, and what he was looking for', () => {
    const page = `<input type="password" id="p" aria-label="Password"><input type="file" id="f">
      <input id="s" placeholder="Search topics…"><input type="hidden" id="h" value="1"><input id="r" readonly>
      <input id="t" aria-label="Goal"><div>Find Minimum in Rotated Sorted Array <textarea id="n"></textarea></div>`;
    const { act, filled } = open(page);
    for (const field of document.querySelectorAll<HTMLInputElement>(
      'input:not([type=file]),textarea',
    )) {
      act(field, () => (field.value = 'words'));
    }
    expect(filled()).toEqual({ t: 'words', n: 'words' });
  });

  it('a choice by its words, and as soon as it is there', async () => {
    const choices = (...words: string[]) =>
      words.map((word, index) => `<option value="${index}">${word}</option>`).join('');
    const given = remembered([['select', 'topic', ''], 'Redis']);
    open(`<select id="topic">${choices('Kafka', 'Redis')}</select>`, given);
    const select = () => document.querySelector('select')!;
    expect(select().value).toBe('1');
    const { filled, act } = open(`<select id="topic">${choices('Choose…')}</select>`, given);
    act(document.body, () => {});
    expect(filled()).toEqual({ topic: 'Redis' });
    select().innerHTML = choices('Choose…', 'Kafka', 'Postgres', 'Redis');
    await vi.waitFor(() => expect(select().value).toBe('3'));
  });

  it('also in an ordinary element that a page has made a field of, and steps whose names he can change', () => {
    open(
      `<h2>Notes</h2><div contenteditable="true" data-placeholder="Your notes…"></div>
       <ul><li><input type="checkbox"><span contenteditable>Learn Go</span></li><li><input type="checkbox"><span contenteditable>Learn gRPC</span></li></ul>
       <p contenteditable="false">Not this</p>`,
      remembered(
        [['words', '', 'your notes', 'notes'], 'Đã học <b>Go</b> 🎯'],
        [['checkbox', '', 'learn grpc', 'notes'], true],
        [['words', '', 'learn grpc', 'notes'], 'Learn gRPC and Protobuf'],
      ),
    );
    expect(document.querySelector('div')!.innerHTML).toBe('Đã học <b>Go</b> 🎯');
    expect(Array.from(document.querySelectorAll('input'), ({ checked }) => checked)).toEqual([false, true]); // prettier-ignore
    expect(Array.from(document.querySelectorAll('span'), ({ textContent }) => textContent)).toEqual(['Learn Go', 'Learn gRPC and Protobuf']); // prettier-ignore
  });
});

describe('the name of a field', () => {
  it.each([
    [
      '<input type="checkbox"> Kafka <b>basics</b><br><input type="checkbox"> Redis',
      ['kafka basics', 'redis'],
    ],
    ['<div>Kafka <label><input type="checkbox"> To do</label></div>', ['kafka']],
    ['<div>Kafka (3/10) <input type="checkbox"> 40%</div>', ['kafka']],
    [
      '<table><tr><th>Step</th><th>Theory</th><th>Practice</th></tr><tr><td>Pods</td><td><input type="checkbox"></td><td><input type="checkbox"></td></tr></table>',
      ['pods theory', 'pods practice'],
    ],
    [
      '<div>Kafka <input type="checkbox"><input type="checkbox"></div>',
      ['kafka #0/2', 'kafka #1/2'],
    ],
    [
      `<div>${'A long list of steps. '.repeat(20)}<input type="checkbox"><input type="checkbox"></div>`,
      ['', ''],
    ],
    ['<label><input type="checkbox"> Đã hoàn thành</label>', ['']],
  ])('%s', (body, expected) => {
    const { memory } = open(body);
    const page = open(body);
    for (const one of document.querySelectorAll('input')) page.act(one, () => one.click());
    expect(page.memory.names('f:').map((name) => name.split('\n')[2])).toEqual(expected);
    expect(memory.names('f:')).toEqual([]);
  });
});

describe('who keeps it', () => {
  const PAGE = box('a', 'Partitions') + box('b', 'Offsets') + '<textarea id="n"></textarea>';
  const keeps = (write: (storage: Storage) => void) => {
    const page = open(PAGE);
    document.body.addEventListener('change', () => write(page.storage), { once: true });
    page.click('#a');
    return page.filled();
  };

  it('the page, when it writes down which steps are done', () => {
    expect(keeps((storage) => storage.setItem('plan', '{"a":true}'))).toEqual({
      a: [true, 'plan'],
    });
    expect(keeps((storage) => storage.setItem('plan', '["Partitions"]'))).toEqual({
      a: [true, 'plan'],
    });
    expect(keeps((storage) => storage.setItem('plan', '[0]'))).toEqual({ a: [true, 'plan'] });
    expect(keeps((storage) => storage.setItem('box-0', 'true'))).toEqual({ a: [true, 'box-0'] });
  });

  it('nobody, when it only counts, or writes down something else', () => {
    for (const text of ['20', '40%', 'dark', '{"points":20,"level":2}']) {
      expect(
        keeps((storage) => storage.setItem('other', text)),
        text,
      ).toEqual({ a: true });
    }
  });

  it('the page, also when it only does with “Save”', () => {
    const page = open(PAGE + '<button>Save</button>');
    page.click('#a');
    const notes = document.querySelector('textarea')!;
    page.act(notes, () => (notes.value = 'acks=all "now"'));
    expect(page.filled()).toEqual({ a: true, n: 'acks=all "now"' });
    vi.advanceTimersByTime(60_000);
    page.act(document.querySelector('button')!, () => {
      page.storage.setItem('theme', '{"dark":true}');
      page.storage.setItem('notes', JSON.stringify({ text: notes.value }));
      page.storage.setItem('boxes', '[true,false]');
    });
    expect(page.filled()).toEqual({ a: [true, 'boxes'], n: ['acks=all "now"', 'notes'] });
  });

  it('not a clock that it writes down all the time', () => {
    const page = open(PAGE);
    for (let second = 0; second < 10; second++) {
      vi.advanceTimersByTime(1_000);
      page.storage.setItem('clock', `{"running":true,"seconds":${second}}`);
    }
    page.act(document.querySelector('#a')!, () => {
      document.querySelector<HTMLInputElement>('#a')!.click();
      page.storage.setItem('clock', '{"running":true,"seconds":11}');
    });
    expect(page.filled()).toEqual({ a: true });
  });

  it('then it decides, also when it says something else the next time', () => {
    const given = remembered([['checkbox', 'a', 'partitions'], true, { keptIn: 'plan' }]);
    for (const texts of [{}, { 'l:plan': '{}' }, { 'l:plan-of-today': '{}' }] as Texts[]) {
      const page = open(PAGE, { ...given, ...texts });
      expect(ticked()).toEqual([]);
      // And that is what counts for a later version.
      page.click('#b');
      expect(page.filled()).toEqual({ a: [false, 'plan'], b: true });
    }
  });
});

describe('filling in', () => {
  it('one box that ticks others does not tick what he has not', () => {
    open(
      `${box('all', 'The whole week')}<div>${box('a', 'Partitions')}${box('b', 'Something new')}</div>`,
      remembered(
        [['checkbox', 'all', 'the whole week'], true],
        [['checkbox', 'a', 'partitions'], true],
      ),
      () =>
        document.querySelector('#all')!.addEventListener('click', () => {
          for (const one of document.querySelectorAll<HTMLInputElement>('div input'))
            one.checked = true;
        }),
    );
    expect(ticked()).toEqual(['all', 'a']);
  });

  it('points are not counted once more each time', () => {
    const points = (texts: Texts, act = false) => {
      const page = open(box('a', 'Partitions') + box('b', 'Offsets'), texts, (storage) => {
        for (const one of document.querySelectorAll('input')) {
          one.addEventListener('click', () => {
            storage.setItem('points', String(Number(storage.getItem('points') ?? 0) + 20));
          });
        }
      });
      if (act) page.click('#a');
      return page;
    };
    const { memory } = points({}, true);
    const texts = Object.fromEntries(['l:', 'f:'].flatMap((way) => memory.names(way)).map((name) => [name, memory.get(name)!])); // prettier-ignore
    const again = points(texts);
    expect(ticked()).toEqual(['a']);
    expect(again.storage.getItem('points')).toBe('20');
  });

  it('“Reset all” also counts for what is on another tab, and “Reset week 1” or “Clear notes” do not', () => {
    const start = () => {
      const page = open(
        `${box('a', 'Partitions')}<button id="all">Reset all</button><button id="week">Reset week 1</button><button id="notes">Clear notes</button>`,
        remembered([['checkbox', 'a', 'partitions'], true], [['checkbox', 'z', 'in week 2'], true]),
      );
      const reset = () => (document.querySelector<HTMLInputElement>('#a')!.checked = false);
      return { ...page, reset };
    };
    const week = start();
    week.act(document.querySelector('#week')!, week.reset);
    expect(week.filled()).toEqual({ a: false, z: true });
    const notes = start();
    notes.act(document.querySelector('#notes')!, notes.reset);
    expect(notes.filled()).toEqual({ a: false, z: true });
    const all = start();
    all.act(document.querySelector('#all')!, all.reset);
    expect(all.filled()).toEqual({ a: false });
  });

  it('ends when a page refuses it, instead of going on for ever', async () => {
    let drawn = 0;
    const draw = () => {
      drawn++;
      document.body.innerHTML = box('a', 'Partitions');
      document.querySelector('input')!.addEventListener('click', draw);
    };
    open('', remembered([['checkbox', 'a', 'partitions'], true]), draw);
    vi.useRealTimers();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(drawn).toBeLessThan(30);
  });

  it('is quick, also with thousands that have another number by now, and in a table', () => {
    const steps = Array.from({ length: 3_000 }, (_, index) => index);
    const words = (step: number) => `Step about ${step * 7} things`;
    let start = performance.now();
    open(
      steps.map((step) => box(`s${step + 1}`, words(step))).join(''),
      remembered(...steps.map((step): Filled => [['checkbox', `s${step}`, words(step).toLowerCase()], true, OLD])), // prettier-ignore
    );
    expect(ticked()).toHaveLength(3_000);
    expect(performance.now() - start).toBeLessThan(20_000);
    start = performance.now();
    const many = open(`<div>${'<div><input type="checkbox"></div>'.repeat(3_650)}</div>`);
    many.click('input');
    expect(Object.values(many.filled())).toEqual([true]);
    expect(performance.now() - start).toBeLessThan(20_000);
    start = performance.now();
    const line = `<tr><td>Exercise</td>${'<td><input type="checkbox"></td>'.repeat(300)}</tr>`;
    const page = open(`<table>${line.repeat(10)}</table>`);
    page.click('input');
    expect(Object.keys(page.filled())).toHaveLength(1);
    expect(performance.now() - start).toBeLessThan(20_000);
  });
});

import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeAll, expect, it } from 'vitest';
import { describeElement } from './describe-element';

beforeAll(() => {
  // jsdom draws nothing, so it does not know what is visible.
  Element.prototype.checkVisibility = function (this: Element) {
    return !this.closest('[hidden]');
  };
});

const describe = (content: ReactNode) => describeElement(render(content).container);

it('writes texts line by line, exactly as they are', () => {
  expect(
    describe(
      <main>
        <h2>Bộ nhớ đệm 🧠</h2>
        <p>
          Đọc <strong>trước</strong>, ghi <code>{'cache.set("k", v)'}</code> sau.
          <br />
          <code>
            <span>cache</span>
            <span>.get()</span>
          </code>
        </p>
        <p />
        <div style={{ display: 'flex' }}>
          <span style={{ display: 'block' }}>Redis</span>
          <span style={{ display: 'block' }}>Core</span>
        </div>
        <ul>
          <li>Một 👨‍👩‍👧‍👦</li>
          <li hidden>Not visible</li>
          <li>Hai</li>
        </ul>
      </main>,
    ),
  ).toBe(
    '## Bộ nhớ đệm 🧠\nĐọc trước, ghi cache.set("k", v) sau.\ncache.get()\nRedis Core\nMột 👨‍👩‍👧‍👦\nHai',
  );
});

it('names buttons and fields, also when they are empty', () => {
  expect(
    describe(
      <form>
        <button aria-label="Close" />
        <button aria-pressed="true">Bold</button>
        <input aria-label="Title" defaultValue="Cache-aside" />
        <textarea aria-label="Description" />
        <label>
          Shuffle <input type="checkbox" defaultChecked />
        </label>
        <select aria-label="Order" defaultValue="b">
          <option value="a">Oldest</option>
          <option value="b">Newest</option>
        </select>
      </form>,
    ),
  ).toBe(
    '[Close] [Bold ✓]\nTitle: Cache-aside\nDescription: (empty)\nShuffle Shuffle: on Order: Newest',
  );
});

it('keeps a row of a table on one line', () => {
  expect(
    describe(
      <div role="grid">
        <div role="row">
          <div role="columnheader">Name</div>
          <div role="columnheader">Topic</div>
        </div>
        <div role="row" aria-selected="true">
          <div role="gridcell">
            <p>Redis Cluster</p>
          </div>
          <div role="gridcell">
            <p>Redis</p>
          </div>
        </div>
      </div>,
    ),
  ).toBe('Name | Topic |\n(selected) Redis Cluster | Redis |');
});

it('leaves out passwords and everything that is private', () => {
  const text = describe(
    <form>
      <input type="password" aria-label="Password" defaultValue="open sesame" />
      <input data-private aria-label="Password" defaultValue="open sesame" />
      <code data-private>hsk_secret</code>
      <span aria-hidden="true">Decoration</span>
      <p>Change the password</p>
    </form>,
  );
  expect(text).toBe('Change the password');
});

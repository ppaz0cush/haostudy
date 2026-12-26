import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useShortcut } from './use-shortcut';

const calls: string[] = [];
beforeEach(() => void calls.splice(0));

type BindingProps = { keys: string; name: string } & Parameters<typeof useShortcut>[2];

function Binding({ keys, name, ...options }: BindingProps) {
  useShortcut(keys, () => calls.push(name), options);
  return null;
}

describe('useShortcut', () => {
  it('prefers what was opened last, and only then falls back to app-wide shortcuts', async () => {
    const user = userEvent.setup();
    const page = <Binding key="page" keys="c" name="page" />;
    const panel = <Binding key="panel" keys="c" name="panel" />;
    // The app shell mounts after its content, which must not make it win.
    const shell = <Binding key="shell" keys="c" name="shell" isFallback />;
    const { rerender } = render([page, panel, shell]);
    await user.keyboard('c');
    rerender([page, shell]);
    await user.keyboard('c');
    rerender([shell]);
    await user.keyboard('c');
    expect(calls).toEqual(['panel', 'page', 'shell']);
  });

  it('stays quiet while someone is typing, unless it is meant for text fields, too', async () => {
    const user = userEvent.setup();
    const { getByRole } = render(
      <>
        <input />
        <Binding keys="c" name="new concept" />
        <Binding keys="mod+k" name="search" inInputs />
      </>,
    );
    await user.type(getByRole('textbox'), 'cache');
    await user.keyboard('{Control>}k{/Control}');
    expect(calls).toEqual(['search']);
    expect(getByRole('textbox')).toHaveProperty('value', 'cache');
  });

  it('gets the keys that an empty field has no use for', async () => {
    const user = userEvent.setup();
    const { getByRole } = render(
      <>
        <input data-yields="space arrowleft" />
        <Binding keys="space" name="reveal" />
        <Binding keys="s" name="skip" />
      </>,
    );
    await user.type(getByRole('textbox'), ' s');
    expect(calls).toEqual(['reveal']);
    expect(getByRole('textbox')).toHaveValue('s');
  });

  it('recognizes keys pressed one after the other', async () => {
    const user = userEvent.setup();
    render([
      <Binding key="b" keys="b" name="b alone" />,
      <Binding key="g b" keys="g b" name="go to boards" />,
    ]);
    await user.keyboard('b');
    await user.keyboard('gb');
    expect(calls).toEqual(['b alone', 'go to boards']);
  });

  it('leaves Enter, Space and Tab to a button or link that has the focus and needs them', async () => {
    const user = userEvent.setup();
    const { getByText } = render(
      <>
        <button type="button" onClick={() => calls.push('button')}>
          First
        </button>
        <a href="#second">Second</a>
        <Binding keys="enter" name="open" />
        <Binding keys="space" name="reveal" />
        <Binding keys="tab" name="add" />
        <Binding keys="delete" name="remove" />
      </>,
    );
    getByText('First').focus();
    await user.keyboard('{Enter} {Delete}{Tab}');
    expect(calls).toEqual(['button', 'button', 'remove']);
    expect(document.activeElement).toBe(getByText('Second'));

    await user.keyboard('{Enter} ');
    expect(calls.splice(0).slice(3)).toEqual(['reveal']);

    getByText('Second').blur();
    await user.keyboard('{Enter} {Tab}');
    expect(calls).toEqual(['open', 'reveal', 'add']);
  });

  it.each(['separator', 'region', 'dialog'])('lets Tab move on from a %s', async (role) => {
    const user = userEvent.setup();
    const { getByRole } = render(
      <>
        <div role={role} tabIndex={0} />
        <button type="button">Next</button>
        <Binding keys="tab" name="add" />
      </>,
    );
    getByRole(role).focus();
    await user.keyboard('{Tab}');
    expect(document.activeElement).toBe(getByRole('button'));
    expect(calls).toEqual([]);
  });

  it('can be left to the side panel while the focus is there', async () => {
    const user = userEvent.setup();
    const { getByText } = render(
      <>
        <button type="button">In the sidebar</button>
        <aside data-panel>
          <button type="button">In the panel</button>
        </aside>
        <Binding keys="escape" name="close panel" />
        <Binding keys="escape" name="clear selection" outsidePanel />
        <Binding keys="delete" name="remove" outsidePanel />
      </>,
    );
    getByText('In the panel').focus();
    await user.keyboard('{Delete}{Escape}');
    expect(calls.splice(0)).toEqual(['close panel']);
    getByText('In the sidebar').focus();
    await user.keyboard('{Delete}');
    getByText('In the sidebar').blur();
    await user.keyboard('{Delete}{Escape}');
    expect(calls).toEqual(['remove', 'remove', 'clear selection']);
  });

  it('stays in the side panel when what had the focus there disappears', async () => {
    const user = userEvent.setup();
    const page = (panel: ReactNode) => (
      <>
        <p>On the page</p>
        {panel}
        <Binding keys="escape" name="close panel" />
        <Binding keys="delete" name="remove" outsidePanel />
      </>
    );
    const { getByText, rerender } = render(
      page(
        <aside data-panel>
          Text
          <button type="button">Gone soon</button>
        </aside>,
      ),
    );
    getByText('Gone soon').focus();
    rerender(page(<aside data-panel>Text</aside>));
    expect(document.activeElement).toBe(document.body);
    await user.keyboard('{Delete}');
    expect(calls).toEqual([]);

    await user.click(getByText('On the page'));
    await user.keyboard('{Delete}');
    expect(calls.splice(0)).toEqual(['remove']);

    await user.click(getByText('Text'));
    await user.keyboard('{Delete}');
    expect(calls).toEqual([]);
    rerender(page(null));
    await user.keyboard('{Delete}');
    expect(calls.splice(0)).toEqual(['remove']);
    // Opened with a key, so the user has not been in this one yet.
    rerender(page(<aside data-panel>Another</aside>));
    await user.keyboard('{Delete}');
    expect(calls).toEqual(['remove']);
  });
});

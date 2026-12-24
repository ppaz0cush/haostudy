import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
});

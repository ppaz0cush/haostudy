import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { OptionEditor } from './OptionEditor';

/** Asks for the name of something new, for which every call of `onRename` creates another one. */
async function typeNewName(keys: string) {
  const onCreate = vi.fn();
  const onDone = vi.fn();
  const view = render(<OptionEditor label="Name" name="" onRename={onCreate} onDone={onDone} />);
  await userEvent.type(screen.getByLabelText('Name'), keys);
  return { onCreate, onDone, ...view };
}

const leavePage = () =>
  act(() => {
    for (const type of ['beforeunload', 'pagehide', 'visibilitychange'])
      window.dispatchEvent(new Event(type));
  });

describe('OptionEditor', () => {
  it('creates something new once when the page is left', async () => {
    const { onCreate, unmount } = await typeNewName('To repeat');
    leavePage();
    expect(onCreate.mock.calls).toEqual([['To repeat']]);
    unmount();
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('closes when something new was created, because typing on would create another one', async () => {
    const { onCreate, onDone, unmount } = await typeNewName('To rep');
    act(() => screen.getByLabelText('Name').blur());
    expect(onDone).toHaveBeenCalled();
    unmount();
    expect(onCreate.mock.calls).toEqual([['To rep']]);
  });

  it('forgets the name on Escape', async () => {
    const { onCreate, onDone, unmount } = await typeNewName('To repeat{Escape}');
    expect(onDone).toHaveBeenCalled();
    leavePage();
    unmount();
    expect(onCreate).not.toHaveBeenCalled();
  });

  describe('after switching to another window and back', () => {
    async function rename(keys: string) {
      const onRename = vi.fn();
      const field = (name: string) => (
        <OptionEditor label="Name" name={name} onRename={onRename} onDone={() => {}}>
          <button>Red</button>
        </OptionEditor>
      );
      const { rerender } = render(field('To do'));
      await userEvent.clear(screen.getByLabelText('Name'));
      await userEvent.type(screen.getByLabelText('Name'), keys);
      return { onRename, change: (name: string) => rerender(field(name)) };
    }
    const switchWindow = () => {
      leavePage();
      fireEvent.blur(screen.getByLabelText('Name'));
    };

    it('restores the name from before with Escape', async () => {
      const { onRename, change } = await rename('To rep');
      switchWindow();
      change('To rep');
      await userEvent.keyboard('eat');
      switchWindow();
      change('To repeat');
      await userEvent.keyboard('{Escape}');
      expect(onRename.mock.calls).toEqual([['To rep'], ['To repeat'], ['To do']]);
    });

    it('keeps with Escape what was changed elsewhere, or before going on to something else', async () => {
      const elsewhere = await rename('To repeat');
      switchWindow();
      elsewhere.change('Weak');
      await userEvent.keyboard('{Escape}');
      expect(elsewhere.onRename.mock.calls).toEqual([['To repeat']]);
      cleanup();

      const { onRename, change } = await rename('To repeat');
      await userEvent.click(screen.getByText('Red'));
      change('To repeat');
      await userEvent.keyboard('{Escape}');
      expect(onRename.mock.calls).toEqual([['To repeat']]);
    });
  });
});

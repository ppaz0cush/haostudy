import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState, type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { handOverInput, hasWaitingInput } from '../lib/waiting-input';
import { InlineEdit } from './InlineEdit';

/** A field whose text really changes. It stays open until it loses the focus. */
function Title({ onCommit }: { onCommit: (title: string) => void }) {
  const [title, setTitle] = useState('Redis');
  return (
    <>
      <Renaming
        value={title}
        onCommit={(next) => {
          onCommit(next);
          setTitle(next);
        }}
      />
      <button onClick={() => setTitle('Valkey')}>Rename elsewhere</button>
    </>
  );
}

/** The browser tells the field that it has lost the focus, but it is still the active element. */
const switchWindow = () => {
  leavePage(['visibilitychange']);
  fireEvent.blur(screen.getByLabelText('Title'));
};

/** A field that is only there while something is being renamed, as in tables and on boards. */
function Renaming(props: Partial<ComponentProps<typeof InlineEdit>>) {
  const [isRenaming, setIsRenaming] = useState(true);
  if (!isRenaming) return null;
  return (
    <InlineEdit
      label="Title"
      value="Redis"
      onCommit={() => {}}
      {...props}
      onDone={() => setIsRenaming(false)}
    />
  );
}

async function edit(keys: string, props: Partial<ComponentProps<typeof InlineEdit>> = {}) {
  const onCommit = vi.fn();
  const view = render(<Renaming onCommit={onCommit} {...props} />);
  await userEvent.click(screen.getByLabelText('Title'));
  await userEvent.keyboard(keys);
  return { onCommit, ...view };
}

const LEAVING = ['beforeunload', 'pagehide', 'visibilitychange'];
const leavePage = (types = LEAVING) =>
  act(() => types.forEach((type) => window.dispatchEvent(new Event(type))));

describe('InlineEdit', () => {
  it('says so when it disappears, and only then', async () => {
    const onDone = vi.fn();
    const field = <InlineEdit label="Title" value="Redis" onCommit={() => {}} onDone={onDone} />;
    // Strict mode pretends once that everything disappears.
    const { rerender } = render(<StrictMode>{field}</StrictMode>);
    await act(async () => {});
    expect(onDone).not.toHaveBeenCalled();
    rerender(<StrictMode />);
    await act(async () => {});
    expect(onDone).toHaveBeenCalled();
  });

  it('saves what was typed when it disappears', async () => {
    const { onCommit, unmount } = await edit(' Cluster ');
    unmount();
    expect(onCommit.mock.calls).toEqual([['Redis Cluster']]);
  });

  it.each(LEAVING)('saves what was typed on %s', async (type) => {
    const { onCommit } = await edit(' Cluster');
    leavePage([type]);
    expect(onCommit.mock.calls).toEqual([['Redis Cluster']]);
  });

  it('saves once, although several events announce the same end', async () => {
    const entered = await edit(' Cluster{Enter}');
    leavePage();
    entered.unmount();
    expect(entered.onCommit).toHaveBeenCalledTimes(1);

    const left = await edit(' Cluster');
    leavePage();
    left.unmount();
    expect(left.onCommit).toHaveBeenCalledTimes(1);
  });

  it('goes on saving after the user came back to the page', async () => {
    const { onCommit, unmount } = await edit(' Clu');
    leavePage();
    await userEvent.keyboard('ster');
    expect(screen.getByLabelText('Title')).toHaveValue('Redis Cluster');
    unmount();
    expect(onCommit.mock.calls).toEqual([['Redis Clu'], ['Redis Cluster']]);
  });

  it('is not saved until it has handed over what was typed, which Ctrl+S makes it do', async () => {
    const { onCommit } = await edit(' Clu');
    expect(hasWaitingInput()).toBe(true);
    act(() => handOverInput());
    expect(hasWaitingInput()).toBe(false);
    await userEvent.keyboard('ster');
    act(() => handOverInput());
    expect(onCommit.mock.calls).toEqual([['Redis Clu'], ['Redis Cluster']]);
    await userEvent.keyboard('s{Escape}');
    expect(hasWaitingInput()).toBe(false);
  });

  it('saves when the user stops typing, unless it is only there for renaming', () => {
    vi.useFakeTimers();
    const saved = [false, true].map((autoFocus) => {
      const onCommit = vi.fn();
      const view = render(<Renaming onCommit={onCommit} autoFocus={autoFocus} />);
      fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Redis Cluster' } });
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      const { calls } = onCommit.mock;
      const before = [...calls];
      view.unmount();
      return [before, calls];
    });
    vi.useRealTimers();
    expect(saved).toEqual([
      [[['Redis Cluster']], [['Redis Cluster']]],
      [[], [['Redis Cluster']]],
    ]);
  });

  it('starts a new line with Shift+Enter and keeps the lines as they are', async () => {
    const { onCommit } = await edit('{Shift>}{Enter}{Enter}{/Shift}  Cluster{Enter}');
    expect(onCommit.mock.calls).toEqual([['Redis\n\n  Cluster']]);
  });

  it('never saves after Escape', async () => {
    const { onCommit, unmount } = await edit(' Cluster{Escape}');
    expect(screen.queryByLabelText('Title')).toBeNull();
    leavePage();
    unmount();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('does not save an empty text when one is required', async () => {
    const { onCommit, unmount } = await edit('{Backspace>5/}', { required: true });
    leavePage();
    unmount();
    expect(onCommit).not.toHaveBeenCalled();
  });

  describe('after switching to another window and back', () => {
    const type = async (keys: string) => {
      const onCommit = vi.fn();
      render(<Title onCommit={onCommit} />);
      await userEvent.click(screen.getByLabelText('Title'));
      await userEvent.keyboard(keys);
      return onCommit;
    };

    it('goes on where the user was', async () => {
      const onCommit = await type(' in ');
      switchWindow();
      expect(onCommit.mock.calls).toEqual([['Redis in']]);
      await userEvent.keyboard('depth{Enter}');
      expect(onCommit.mock.calls).toEqual([['Redis in'], ['Redis in depth']]);
      expect(screen.queryByLabelText('Title')).toBeNull();
    });

    it('goes on in the line that was just started', async () => {
      const onCommit = await type('{Shift>}{Enter}{/Shift}');
      switchWindow();
      await userEvent.keyboard('Streams{Enter}');
      expect(onCommit.mock.calls).toEqual([['Redis\nStreams']]);
    });

    it('restores what was there before with Escape', async () => {
      const onCommit = await type(' Clu');
      switchWindow();
      await userEvent.keyboard('ster');
      switchWindow();
      await userEvent.keyboard('s{Escape}');
      expect(onCommit.mock.calls).toEqual([['Redis Clu'], ['Redis Cluster'], ['Redis']]);
    });

    it('keeps with Escape what was changed elsewhere', async () => {
      const onCommit = await type(' Clu');
      switchWindow();
      fireEvent.click(screen.getByText('Rename elsewhere'));
      expect(screen.getByLabelText('Title')).toHaveValue('Valkey');
      await userEvent.keyboard('{Escape}');
      expect(onCommit.mock.calls).toEqual([['Redis Clu']]);
    });
  });
});

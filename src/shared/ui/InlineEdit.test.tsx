import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { InlineEdit } from './InlineEdit';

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
});

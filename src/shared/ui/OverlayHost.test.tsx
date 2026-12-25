import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { InlineEdit } from './InlineEdit';
import { OverlayHost } from './OverlayHost';
import { openMenu } from './overlays';

/** A list with a menu, as tables have it. */
function List({ onRename }: { onRename: (name: string) => void }) {
  const [renaming, setRenaming] = useState(false);
  return (
    <>
      <div
        role="grid"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          openMenu(event.currentTarget, [
            { label: 'Rename', onSelect: () => setRenaming(true) },
            { label: 'Archive', onSelect: () => {} },
          ]);
        }}
      >
        {renaming && (
          <InlineEdit
            label="Name"
            value="Redis"
            autoFocus
            onCommit={onRename}
            onDone={() => setRenaming(false)}
          />
        )}
      </div>
      <OverlayHost />
    </>
  );
}

describe('the shared menu', () => {
  it('leaves the focus to a field that one of its entries has opened', async () => {
    const onRename = vi.fn();
    render(<List onRename={onRename} />);
    screen.getByRole('grid').focus();
    await userEvent.keyboard('m');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    await userEvent.keyboard('Valkey{Enter}');
    expect(onRename).toHaveBeenCalledWith('Valkey');
    expect(screen.getByRole('grid')).toHaveFocus();
  });

  it('gives the focus back otherwise', async () => {
    render(<List onRename={() => {}} />);
    screen.getByRole('grid').focus();
    await userEvent.keyboard('m');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Archive' }));
    await waitFor(() => expect(screen.getByRole('grid')).toHaveFocus());
  });
});

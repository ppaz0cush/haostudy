import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { useShortcut } from '@/shared/shortcuts';
import { ResizeHandle } from './ResizeHandle';

it('keeps the arrow keys to itself while it has the focus', async () => {
  const onMove = vi.fn();
  const onResize = vi.fn();
  function Page() {
    useShortcut(['arrowleft', 'arrowright', 'arrowup', 'arrowdown'], onMove);
    return (
      <ResizeHandle
        label="Resize sidebar"
        edge="right"
        width={200}
        min={100}
        max={300}
        defaultWidth={200}
        onResize={onResize}
      />
    );
  }
  const user = userEvent.setup();
  const { getByLabelText } = render(<Page />);
  getByLabelText('Resize sidebar').focus();
  await user.keyboard('{ArrowRight}{ArrowUp}{ArrowDown}');
  expect(onResize.mock.calls).toEqual([[216]]);
  expect(onMove).not.toHaveBeenCalled();
});

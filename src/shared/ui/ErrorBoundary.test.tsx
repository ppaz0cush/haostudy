import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ErrorBoundary } from './ErrorBoundary';

afterEach(cleanup);

// React reports every error in the console, also the caught ones.
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));

it('shows the content again when the reason for the error is gone', () => {
  let isBroken = true;
  const Content = () => {
    if (isBroken) throw new Error('The text is unreadable');
    return 'The text';
  };
  render(
    <ErrorBoundary onClose={() => {}}>
      <Content />
    </ErrorBoundary>,
  );
  const tryAgain = () => fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  tryAgain();
  expect(screen.getByRole('alert').textContent).toContain('The text is unreadable');
  isBroken = false;
  tryAgain();
  expect(screen.getByText('The text')).toBeDefined();
});

it('says it in a dialog where there is no other place, which can be opened again', () => {
  const App = () => {
    const [opened, setOpened] = useState(0);
    const Broken = () => {
      if (opened === 1) throw new Error('The dialog is broken');
      return opened > 1 && 'The dialog';
    };
    return (
      <>
        <button onClick={() => setOpened(2)}>Open again</button>
        <ErrorBoundary inDialog onClose={() => setOpened(0)}>
          <Broken />
        </ErrorBoundary>
        <button onClick={() => setOpened(1)}>Open</button>
      </>
    );
  };
  render(<App />);
  fireEvent.click(screen.getByText('Open'));
  expect(screen.getByRole('dialog').textContent).toContain('The dialog is broken');
  fireEvent.click(screen.getByText('Close'));
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.click(screen.getByText('Open again'));
  expect(screen.getByText('The dialog')).toBeDefined();
});

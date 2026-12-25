import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

afterEach(cleanup);

it('shows the content again when the reason for the error is gone', () => {
  // React reports every error in the console, also the caught ones.
  vi.spyOn(console, 'error').mockImplementation(() => {});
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

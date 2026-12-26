import { act, render, screen, waitFor } from '@testing-library/react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Toaster } from '@/shared/ui/Toaster';
import { noteRecovery, reportFailures } from './report-failures';

it('does not report what React has repaired on its own', async () => {
  const written = vi.spyOn(console, 'error').mockImplementation(() => {});
  reportFailures();
  render(<Toaster />);
  let attempts = 0;
  const FailsOnce = () => {
    attempts += 1;
    if (attempts === 1) throw new Error('Changed while it was drawn');
    return 'The page';
  };
  const place = document.body.appendChild(document.createElement('div'));
  act(() => createRoot(place, { onRecoverableError: noteRecovery }).render(<FailsOnce />));

  expect(place.textContent).toBe('The page');
  expect(screen.queryByText('That did not work')).toBeNull();
  expect(String(written.mock.lastCall)).toContain('Changed while it was drawn');

  window.dispatchEvent(new ErrorEvent('error', { error: new Error('Nobody has repaired this') }));
  await waitFor(() => expect(screen.getByText('That did not work')).toBeDefined());
});

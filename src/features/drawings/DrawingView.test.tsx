import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { DataGateway } from '@/data/gateway/types';
import { connectGateway } from '@/data/persistence';
import { DrawingView } from './DrawingView';

it('does not take the text away when it cannot be read', async () => {
  // React reports every error in the console, also the caught ones.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const unreadable = { id: 'drw_1', content: {}, preview: null, conflicts: [] };
  connectGateway({ getContent: async () => unreadable } as unknown as DataGateway);
  render(
    <>
      <p>The text</p>
      <DrawingView id="drw_1" caption="" />
    </>,
  );
  expect(await screen.findByText(/^This drawing could not be shown/)).toBeDefined();
  expect(screen.getByText('The text')).toBeDefined();
});

import { act, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { receiveDrawing } from '@/data/drawings';
import type { DataGateway } from '@/data/gateway/types';
import { fingerprint } from '@/data/merge';
import { connectGateway } from '@/data/persistence';
import type { Drawing, DrawingContent } from '@/domain';
import { DrawingView } from './DrawingView';
import { updatePicture } from './picture';

/** Pictures that the test hands over when it wants to. */
const arrive = vi.hoisted(() => new Map<string, () => void>());
vi.mock('./picture', () => ({
  updatePicture: vi.fn(async () => {}),
  pictureUrl: ({ attachmentId }: { attachmentId: string }) =>
    new Promise((resolve) =>
      arrive.set(attachmentId, () => resolve({ url: `data:,${attachmentId}`, origin: null })),
    ),
}));

const content = (plainText: string, format = 'excalidraw'): DrawingContent => ({
  format,
  formatVersion: 2,
  scene: { elements: [plainText] },
  files: {},
  plainText,
});
/** `of` is what the stored picture shows. */
const drawingWith = (id: string, now: DrawingContent, picture?: string, of = now): Drawing => ({
  id,
  content: now,
  preview: picture
    ? { attachmentId: picture, width: 200, height: 100, contentKey: fingerprint(of) }
    : null,
  conflicts: [],
  createdAt: '2026-01-02T03:04:05.678Z',
  updatedAt: '2026-01-02T03:04:05.678Z',
});
const show = (drawing: Drawing) => {
  connectGateway({ getContent: async () => drawing } as unknown as DataGateway);
  render(<DrawingView id={drawing.id} caption="" />);
};
const shown = () => document.querySelector('img')?.getAttribute('src') ?? null;
const arrives = async (picture: string) => {
  await vi.waitFor(() => expect(arrive.has(picture)).toBe(true));
  await act(async () => arrive.get(picture)!());
};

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

it('never shows an old picture, not even until the new one is there', async () => {
  const [before, after] = [content('Ba phân vùng'), content('Bốn phân vùng 🎉')];
  show(drawingWith('drw_2', before, 'att_before'));
  await arrives('att_before');
  expect(shown()).toBe('data:,att_before');

  // An AI has changed it, which takes the picture away.
  act(() => receiveDrawing('drw_2', drawingWith('drw_2', after)));
  expect(shown()).toBeNull();
  expect(updatePicture).toHaveBeenCalledWith('drw_2');
  expect(await screen.findByText('Making the picture…')).toBeDefined();

  act(() => receiveDrawing('drw_2', drawingWith('drw_2', after, 'att_after')));
  expect(shown()).toBeNull();
  await arrives('att_after');
  expect(shown()).toBe('data:,att_after');

  // An earlier version was put back, which keeps the picture that is stored.
  act(() => receiveDrawing('drw_2', drawingWith('drw_2', before, 'att_after', after)));
  expect(shown()).toBeNull();
});

it('shows the picture of a drawing that only a later version understands', async () => {
  show(drawingWith('drw_3', content('?', 'hologram'), 'att_later', content('unknown')));
  await arrives('att_later');
  expect(shown()).toBe('data:,att_later');
});

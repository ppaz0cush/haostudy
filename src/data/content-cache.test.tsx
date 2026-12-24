import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { createContentCache } from './content-cache';
import type { DataGateway } from './gateway/types';
import { connectGateway } from './persistence';

afterEach(cleanup);

it('keeps what is shown, even when that is more than it usually keeps', async () => {
  let reads = 0;
  const getContent = async (_: string, id: string) => {
    reads++;
    return { id };
  };
  connectGateway({ getContent } as unknown as DataGateway);
  const cache = createContentCache('drawings');
  const useItem = cache.use;
  const Item = ({ id }: { id: string }) => <i>{useItem(id).status}</i>;
  const ids = Array.from({ length: 200 }, (_, index) => `drw_${index}`);
  const { container, unmount } = render(ids.map((id) => <Item key={id} id={id} />));
  await waitFor(() => expect(container.textContent).toBe('ready'.repeat(200)));
  expect(reads).toBe(200);
  expect(cache.get('drw_0')).toBeDefined();

  unmount();
  await cache.load('drw_new');
  expect(cache.get('drw_0')).toBeUndefined();
  expect(cache.get('drw_new')).toBeDefined();
});

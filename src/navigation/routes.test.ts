import { describe, expect, it } from 'vitest';
import { isPage, routes } from './routes';

describe('isPage', () => {
  it('knows every page, and nothing else on the same server', () => {
    for (const path of [routes.trash, routes.board('b1'), routes.explore('c1', { depth: 2 })]) {
      expect(isPage(path), path).toBe(true);
    }
    for (const path of ['/', '/api/files/f1', '/knowledgeable', 'knowledge']) {
      expect(isPage(path), path).toBe(false);
    }
  });
});

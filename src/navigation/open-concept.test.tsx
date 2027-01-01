import { act, render } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { goTo, openConcept, useConnectedRouter } from './open-concept';
import { usePageDrawing, usePagePassage, type PassageTarget } from './passage';

let address = '';
let passage: PassageTarget | null = null;
let drawing: ReturnType<typeof usePageDrawing>;

function Page() {
  useConnectedRouter();
  const { pathname, search, hash } = useLocation();
  const [shownPassage, shownDrawing] = [usePagePassage(), usePageDrawing()];
  useLayoutEffect(() => {
    address = pathname + search + hash;
    [passage, drawing] = [shownPassage, shownDrawing];
    // What the browser would do with the address, which this router keeps for itself.
    window.history.replaceState(null, '', address);
  });
  return null;
}

const openAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Page />
    </MemoryRouter>,
  );
afterEach(() => window.history.replaceState(null, '', '/'));

describe('openConcept', () => {
  it('shows it in the side panel, and leaves the page behind it alone', () => {
    openAt('/folders/fol_1?view=tbv_1');
    act(() => openConcept('cpt_1'));
    expect(address).toBe('/folders/fol_1?view=tbv_1&peek=concept:cpt_1');
    act(() => openConcept('cpt_2', { show: 'beside', blockId: 'blk_1' }));
    expect(address).toBe('/folders/fol_1?view=tbv_1&peek=concept:cpt_2:blk_1');
  });

  it('goes to its page, to a passage in it, or to a drawing on the full screen', () => {
    openAt('/folders/fol_1');
    act(() => openConcept('cpt_1', { show: 'full' }));
    expect(address).toBe('/concepts/cpt_1');
    act(() => openConcept('cpt_1', { show: 'full', blockId: 'blk 1' }));
    expect(address).toBe('/concepts/cpt_1#blk%201');
    act(() => openConcept('cpt_1', { show: 'full', drawingId: 'drw_1' }));
    expect(address).toBe('/concepts/cpt_1?drawing=drw_1');
    expect(drawing.drawingId).toBe('drw_1');
    act(() => drawing.close());
    expect(address).toBe('/concepts/cpt_1');
  });

  it('goes to the same passage again when it is asked twice', () => {
    openAt('/concepts/cpt_1');
    act(() => openConcept('cpt_1', { show: 'full', blockId: 'blk_1' }));
    const first = passage;
    act(() => openConcept('cpt_1', { show: 'full', blockId: 'blk_1' }));
    expect(passage).toMatchObject({ blockId: 'blk_1' });
    expect(passage?.request).not.toBe(first?.request);
  });

  it('opens no second one beside the page of the same concept', () => {
    openAt('/concepts/cpt_1');
    act(() => openConcept('cpt_1'));
    expect(address).toBe('/concepts/cpt_1');
    act(() => openConcept('cpt_1', { blockId: 'blk_1' }));
    expect(address).toBe('/concepts/cpt_1#blk_1');
  });
});

it('says so when nobody has connected the router', () => {
  expect(() => goTo('/practice')).toThrow('before the app is there');
});

import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { DrawingEngine } from './engine';
import { loadFont } from './text-lines';

/** An SVG that React draws, as a file: for backups, programs and the version before. In the app, such a drawing is always drawn anew. */
export async function pictureOf(
  draw: () => ReactElement,
): ReturnType<DrawingEngine['renderPicture']> {
  await loadFont().catch(console.warn);
  const container = document.createElement('div');
  const root = createRoot(container);
  flushSync(() => root.render(draw()));
  const svg = container.querySelector('svg')!;
  const picture = {
    // As HTML, a space that does not break would become something that no SVG can have.
    svg: new XMLSerializer().serializeToString(svg),
    width: Number(svg.getAttribute('width')),
    height: Number(svg.getAttribute('height')),
  };
  root.unmount();
  return picture;
}

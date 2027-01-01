import { exportToSvg, getCommonBounds } from '@excalidraw/excalidraw';
import type { DrawingEngine } from '../engine';
import { loadFile, readScene } from './scene';

const WHITE = '#ffffff';
const PADDING = 8;

export const renderPicture: DrawingEngine['renderPicture'] = async (content, readFile) => {
  const { elements, appState } = readScene(content);
  const files = await Promise.all(
    Object.entries(content.files).map(([fileId, id]) => loadFile(fileId, id, readFile)),
  );
  const svg = await exportToSvg({
    elements,
    appState: {
      ...appState,
      // The picture takes on the color of the page, unless the user has chosen one.
      exportBackground: (appState?.viewBackgroundColor ?? WHITE) !== WHITE,
      exportWithDarkMode: false,
    },
    files: Object.fromEntries(files.map((file) => [file.id, file])),
    exportPadding: PADDING,
  });
  // Without a connection, it would have another font for good. The next attempt is made as soon as the drawing is shown again.
  if (/url\((?!data:)/.test(svg.querySelector('style')?.textContent ?? '')) {
    throw new Error('Its font could not be loaded');
  }
  // For the signs that lie on it. The titles of frames stand above everything else, so the lower edge is what is certain.
  const [left, , , bottom] = getCommonBounds(elements);
  const top = bottom + PADDING - Number(svg.getAttribute('height'));
  svg.setAttribute('data-origin', `${(left - PADDING).toFixed(2)} ${top.toFixed(2)}`);
  // The space that is left for the words on a line is as large as the line. A level line has no height, and would not
  // be drawn at all.
  for (const mask of svg.querySelectorAll('mask:not([id^="mask-image-crop-"])')) {
    mask.setAttribute('maskUnits', 'userSpaceOnUse');
  }
  // The names of frames are so pale that nobody can read them in a small picture.
  for (const name of svg.querySelectorAll('text[font-family^="Helvetica"][fill="#999999"]')) {
    name.setAttribute('fill', '#6c757d');
  }
  return {
    svg: svg.outerHTML,
    width: Math.ceil(Number(svg.getAttribute('width'))),
    height: Math.ceil(Number(svg.getAttribute('height'))),
  };
};

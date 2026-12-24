import { exportToSvg } from '@excalidraw/excalidraw';
import type { DrawingEngine } from '../engine';
import { loadFile, readScene } from './scene';

const WHITE = '#ffffff';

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
    exportPadding: 8,
  });
  return {
    svg: svg.outerHTML,
    width: Math.ceil(Number(svg.getAttribute('width'))),
    height: Math.ceil(Number(svg.getAttribute('height'))),
  };
};

import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useEntities } from '@/data';
import { PICTURE_COLORS } from '../colors';
import type { DrawingEngine } from '../engine';
import { loadFont } from '../text-lines';
import { GraphEditor } from './GraphEditor';
import { GraphSvg } from './GraphPicture';

/** For backups, programs and old versions. In the app, a graph is always drawn anew. */
const renderPicture: DrawingEngine['renderPicture'] = async (content) => {
  await loadFont().catch(console.warn);
  const container = document.createElement('div');
  const root = createRoot(container);
  const knowledge = useEntities.getState();
  flushSync(() =>
    root.render(<GraphSvg content={content} knowledge={knowledge} colors={PICTURE_COLORS} />),
  );
  const svg = container.querySelector('svg')!;
  const picture = {
    svg: new XMLSerializer().serializeToString(svg),
    width: Number(svg.getAttribute('width')),
    height: Number(svg.getAttribute('height')),
  };
  root.unmount();
  return picture;
};

export const graphEngine: DrawingEngine = { Editor: GraphEditor, renderPicture };

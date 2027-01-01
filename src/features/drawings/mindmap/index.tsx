import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { useEntities } from '@/data';
import type { DrawingEngine } from '../engine';
import { PICTURE_COLORS } from '../colors';
import { loadFont } from '../text-lines';
import { MapPicture } from './MapPicture';
import { MindmapEditor } from './MindmapEditor';

/** For backups, programs and the version before. In the app, a mindmap is always drawn anew. */
const renderPicture: DrawingEngine['renderPicture'] = async (content) => {
  await loadFont().catch(console.warn);
  const container = document.createElement('div');
  const root = createRoot(container);
  const knowledge = useEntities.getState();
  flushSync(() =>
    root.render(
      <MapPicture content={content} knowledge={knowledge} colors={PICTURE_COLORS} isForFile />,
    ),
  );
  const svg = container.querySelector('svg')!;
  const picture = {
    // As HTML, a space that does not break would become something that no SVG can have.
    svg: new XMLSerializer().serializeToString(svg),
    width: Number(svg.getAttribute('width')),
    height: Number(svg.getAttribute('height')),
  };
  root.unmount();
  return picture;
};

export const mindmapEngine: DrawingEngine = { Editor: MindmapEditor, renderPicture };

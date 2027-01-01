/* What is needed to show drawings on a page that can only be read, without the editors and without the store of the app. */
export { PAGE_COLORS } from './colors';
export { GraphSvg } from './graph/GraphSvg';
export { MapPicture } from './mindmap/MapPicture';
export { showNoteOn } from './nodes/note';
export { SignShapes, type OpenConcept } from './nodes/SignShapes';
export { originOf, urlOf } from './picture-address';
export { placeSigns } from './excalidraw/concept-links';
export { useFont } from './use-font';

/** Two megabytes, so only when there is such a drawing. */
export const loadExcalidrawPicture = () =>
  import('./excalidraw/render-picture').then(({ renderPicture }) => renderPicture);

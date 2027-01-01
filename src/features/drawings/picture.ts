import {
  getCachedDrawing,
  hasCurrentPreview,
  readAttachment,
  reserveDrawing,
  saveDrawingPreview,
} from '@/data';
import type { Drawing, DrawingContent, DrawingPreview, Id } from '@/domain';
import { toDataUrl } from '@/shared/lib/data-url';
import { loadEngine } from './engines';

async function render(drawing: Drawing): Promise<void> {
  const { id, content } = drawing;
  const engine = await loadEngine(content.format);
  saveDrawingPreview(id, content, await engine.renderPicture(content, readAttachment));
}

const running = new Map<Id, Promise<void>>();

/**
 * Makes the picture of a drawing when it is missing or outdated: after drawing, after a crash, and
 * after a change by an AI or a program. While another tab has the drawing, that tab will do it.
 * `isLost` says that the stored picture turned out to be unreadable.
 */
export function updatePicture(id: Id, { isLost = false } = {}): Promise<void> {
  const existing = running.get(id);
  if (existing) return existing;
  const update = async () => {
    const release = await reserveDrawing(id);
    if (!release) return;
    try {
      let isWanted = isLost;
      let drawing = getCachedDrawing(id);
      // It may change again while its picture is made.
      while (drawing?.content.scene && (isWanted || !hasCurrentPreview(drawing))) {
        await render(drawing);
        isWanted = false;
        drawing = getCachedDrawing(id);
      }
    } finally {
      release();
    }
  };
  const promise = update().finally(() => running.delete(id));
  running.set(id, promise);
  return promise;
}

/** A picture as an address, and which place of the drawing its upper left corner shows. Null when the kind of drawing does not say that, or did not when it was made. */
export interface ShownPicture {
  url: string;
  origin: { x: number; y: number } | null;
}

const urls = new Map<string, Promise<ShownPicture>>();

const ORIGIN = /^<svg[^>]*?\sdata-origin="(-?[\d.]+) (-?[\d.]+)"/;
function originOf(svg: string): ShownPicture['origin'] {
  const [, x, y] = ORIGIN.exec(svg) ?? [];
  return x && y ? { x: Number(x), y: Number(y) } : null;
}

/** Pictures never change, so each one is prepared once per theme. */
export function pictureUrl(
  { attachmentId }: DrawingPreview,
  theme: 'light' | 'dark',
): Promise<ShownPicture> {
  const key = `${attachmentId} ${theme}`;
  const existing = urls.get(key);
  if (existing) return existing;
  const loading = readAttachment(attachmentId)
    .then((blob) => blob.text())
    .then(async (svg) => ({ url: await urlOf(svg, theme), origin: originOf(svg) }));
  urls.set(key, loading);
  loading.catch(() => urls.delete(key));
  return loading;
}

/** A picture of content for which none is stored, such as an earlier version. */
export async function drawPicture(
  content: DrawingContent,
  theme: 'light' | 'dark',
): Promise<{ url: string; width: number }> {
  const engine = await loadEngine(content.format);
  const { svg, width } = await engine.renderPicture(content, readAttachment);
  return { url: await urlOf(svg, theme), width };
}

/** An address that belongs to no website, for the same reason as in `data/attachments.ts`: the picture may contain a script. */
const urlOf = (svg: string, theme: 'light' | 'dark'): Promise<string> =>
  toDataUrl(new Blob([theme === 'dark' ? darken(svg) : svg], { type: 'image/svg+xml' }));

const INVERT = 'invert(93%) hue-rotate(180deg)';
/** Undoes the above, so that photos and screenshots keep their colors. */
const RESTORE = 'invert(100%) hue-rotate(180deg) saturate(1.25)';

function darken(svg: string): string {
  const picture = new DOMParser().parseFromString(svg, 'image/svg+xml');
  picture.documentElement.setAttribute('filter', INVERT);
  for (const image of picture.querySelectorAll('image')) image.setAttribute('filter', RESTORE);
  return new XMLSerializer().serializeToString(picture);
}

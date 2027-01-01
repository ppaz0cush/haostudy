import { toDataUrl } from '@/shared/lib/data-url';

/** A picture as an address, and which place of the drawing its upper left corner shows. Null when the kind of drawing does not say that, or did not when it was made. */
export interface ShownPicture {
  url: string;
  origin: { x: number; y: number } | null;
}

const ORIGIN = /^<svg[^>]*?\sdata-origin="(-?[\d.]+) (-?[\d.]+)"/;
export function originOf(svg: string): ShownPicture['origin'] {
  const [, x, y] = ORIGIN.exec(svg) ?? [];
  return x && y ? { x: Number(x), y: Number(y) } : null;
}

/** An address that belongs to no website, for the same reason as in `data/attachments.ts`: the picture may contain a script. */
export const urlOf = (svg: string, theme: 'light' | 'dark'): Promise<string> =>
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

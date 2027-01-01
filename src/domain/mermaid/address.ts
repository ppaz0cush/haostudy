import { fromBase64Url, toBase64Url } from '../base64';
import { repairMermaid } from './repair';

/** What a link of mermaid.live has behind the “#”. The part before the colon says how it is packed. */
interface LiveDiagram {
  code: string;
  /** Settings, as JSON in a text. */
  mermaid: string;
  autoSync: boolean;
  updateDiagram: boolean;
  panZoom: boolean;
}

/**
 * Where a diagram can be seen: the website draws it in the browser from what stands behind the “#”, which the browser sends to nobody. The code is repaired on the way, and what is stored stays as
 * it is. In January 2027 the website ignored the theme and was as light or dark as the computer.
 */
export function mermaidAddress(code: string, theme: 'dark' | 'light'): string {
  const diagram: LiveDiagram = {
    code: repairMermaid(code),
    mermaid: JSON.stringify({ theme: theme === 'dark' ? 'dark' : 'default' }),
    autoSync: true,
    updateDiagram: true,
    panZoom: true,
  };
  const packed = packWithoutCompressing(new TextEncoder().encode(JSON.stringify(diagram)));
  return `https://mermaid.live/view#pako:${toBase64Url(packed)}`;
}

const MOST_IN_A_PART = 0xffff;

/**
 * As zlib packs something that it cannot make smaller. The browser can only compress while somebody waits, and a tab that is opened after waiting would be blocked. So the address is ready before the
 * click, and a bit longer.
 */
function packWithoutCompressing(bytes: Uint8Array): Uint8Array {
  const parts: number[][] = [[0x78, 0x01]];
  for (let at = 0; at === 0 || at < bytes.length; at += MOST_IN_A_PART) {
    const part = bytes.subarray(at, at + MOST_IN_A_PART);
    const isLast = at + MOST_IN_A_PART >= bytes.length;
    const { length } = part;
    parts.push([Number(isLast), length & 0xff, length >> 8, ~length & 0xff, (~length >> 8) & 0xff]);
    parts.push([...part]);
  }
  let [a, b] = [1, 0];
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  parts.push([b >> 8, b & 0xff, a >> 8, a & 0xff]);
  return Uint8Array.from(parts.flat());
}

const LIVE_LINK =
  /^https:\/\/(?:www\.)?mermaid\.live\/(?:edit|view|embed)\/?(?:\?[^\s#]*)?#(pako|base64):(\S+)$/;

/** Whether the text is nothing but a link to a diagram at mermaid.live. */
export const isMermaidLink = (text: string): boolean => LIVE_LINK.test(text.trim());

/** The code that is in such a link. Null when it cannot be read. */
export async function readMermaidLink(link: string): Promise<string | null> {
  const [, packing, data = ''] = LIVE_LINK.exec(link.trim()) ?? [];
  try {
    const bytes = fromBase64Url(decodeURIComponent(data));
    const text = packing === 'pako' ? await unpack(bytes) : new TextDecoder().decode(bytes);
    const { code } = JSON.parse(text) as Partial<LiveDiagram>;
    return typeof code === 'string' && code.trim() ? code.replace(/\r\n?/g, '\n') : null;
  } catch {
    return null;
  }
}

const unpack = (bytes: Uint8Array<ArrayBuffer>): Promise<string> =>
  new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();

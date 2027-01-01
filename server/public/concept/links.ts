import { conceptOfLink, inlineToText, readNote, writeNote, type DocText, type Id } from '@/domain';

/** Where a link leads for strangers. Null when it leads nowhere for them: then only its words are sent. */
export type LinkFor = (href: string) => string | null;

/** Ids of everything that HaoStudy has. Those of concepts can also be words, as in the example content. */
const ID =
  /(?<![a-z0-9])(?:(?:doc_)?cpt_[\w-]{3,}|(?:top|rlt|rel|doc|att|drw|blk|pag|fld|cho|fol|tbv|res|ses|wsp)_[a-z0-9]{12}(?![a-z0-9]))/g;

/** Computers that only he can reach, and everything else of his at Cloudflare: strangers do not need to know where the app is. */
function isHis(host: string, address: string): boolean {
  const [, ...domain] = new URL(address).hostname.split('.');
  const isNeighbor = domain.length > 1 && host.endsWith(`.${domain.join('.')}`);
  return (
    isNeighbor ||
    /(^|\.)localhost$|\.(local|lan|internal|home)$|^[^.]*$/.test(host) ||
    /^(127|10)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

/** The concept that a link means. A website can have a path like that as well, but no concept of ours. */
export function conceptMeant(href: string): Id | null {
  const id = conceptOfLink(href);
  return id && (href.startsWith('/') || id.startsWith('cpt_')) ? id : null;
}

export interface PublicPlaces {
  /** The address at which this page is as well. */
  address: string;
  /** Whether everybody can open `<address>/<link>`. The link of a concept is its id. */
  isPublic: (link: string) => boolean;
}

/** What a stored text says about other pages that could be public, for asking about all of them at once: the ids of concepts, and links of Render. */
export const linksNamedIn = (stored: string, address: string): string[] => [
  ...new Set([
    ...Array.from(stored.matchAll(/cpt_[\w-]+/g), ([id]) => id),
    ...Array.from(stored.matchAll(atAddress(address)), ([, link]) => link!.toLowerCase()),
  ]),
];
const atAddress = (address: string) =>
  new RegExp(
    String.raw`${address.replaceAll(/[.:/]/g, String.raw`\$&`)}/([\w-]+)[^\s"\\()<>]*`,
    'gi',
  );

/** Only websites, mail, and other pages that are public. Everything else, such as a folder of the app, leads to what is private. */
export const createLinkFor =
  ({ address, isPublic }: PublicPlaces): LinkFor =>
  (href) => {
    const conceptId = conceptMeant(href);
    if (conceptId) return isPublic(conceptId) ? `/${conceptId}` : null;
    const url = URL.parse(href);
    if (!url || !['http:', 'https:', 'mailto:'].includes(url.protocol)) return null;
    if (url.origin === address) {
      const link = url.pathname
        .slice(1)
        .toLowerCase()
        .replace(/\.html?$/, '');
      return isPublic(link) ? `/${link}` : null;
    }
    if (url.protocol !== 'mailto:' && isHis(url.hostname, address)) return null;
    return href.search(ID) < 0 ? href : null;
  };

/** A note with the links that strangers can follow. Of all others, the words stay. */
export const publicNote = (note: string, linkFor: LinkFor): string =>
  writeNote(
    readNote(note).map((line) => ({
      ...line,
      content: line.content.flatMap((item) => {
        if (item.type !== 'link') return item;
        const href = linkFor(item.href);
        return href === null ? plain(item.content) : { ...item, href };
      }),
    })),
  );

const plain = (content: readonly DocText[]): DocText[] =>
  inlineToText([...content]) ? [...content] : [];

const GONE = '…';
/** What ends an address in a text that is JSON. */
const ENDS = /[\s"\\()<>[\]{},]/;

/**
 * The last net below everything else, for what somebody has written or pasted as words: an id that strangers must not know, with the address that it is in, and the address of a page that
 * is private, become “…”. Takes JSON, and only ever changes what is in a text. `known` are the ids of what belongs to the page itself.
 */
export function withoutPrivate(
  json: string,
  { address, isPublic }: PublicPlaces,
  known: ReadonlySet<Id>,
): string {
  const text = json.replaceAll(atAddress(address), (whole, link: string) =>
    isPublic(link.toLowerCase()) ? whole : GONE,
  );
  let result = '';
  let at = 0;
  for (const { 0: id, index } of text.matchAll(ID)) {
    if (index < at || known.has(id) || isPublic(id)) continue;
    let [start, end] = [index, index + id.length];
    while (start > at && !ENDS.test(text[start - 1]!)) start--;
    while (end < text.length && !ENDS.test(text[end]!)) end++;
    result += text.slice(at, start) + GONE;
    at = end;
  }
  return result + text.slice(at);
}

import { conceptOfLink, inlineToText, readNote, writeNote, type DocText, type Id } from '@/domain';

/** Where a link leads for strangers. Null when it leads nowhere for them: then only its words are sent. */
export type LinkFor = (href: string) => string | null;

/** Ids of everything that HaoStudy has. Those of concepts can also be words, as in the example content. In an address, what stands before one can be written as "%2F". */
const NAME = String.raw`(?:(?:doc_)?cpt_[\w-]{3,}|(?:top|rlt|rel|doc|att|drw|blk|pag|fld|cho|fol|tbv|res|ses|wsp)_[a-z0-9]{12}(?![a-z0-9]))`;
const ID = new RegExp(String.raw`(?:(?<![a-z0-9])|(?<=%[0-9a-fA-F]{2}))${NAME}`, 'g');

/** How every address of his at Cloudflare ends, that of the app as well: strangers do not need to know where it is. Here, it is only the one for what is public. */
function endOf(address: string): string {
  const { hostname, host } = new URL(address);
  const [, ...domain] = hostname.split('.');
  return domain.length > 1 ? `.${domain.join('.')}` : host;
}

/** Computers that only he can reach. */
const isNear = (host: string): boolean =>
  /(^|\.)localhost$|\.(local|lan|internal|home)$|^[^.]*$/.test(host) ||
  /^(127|10)\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(host);

/** Whether it names something in HaoStudy, however that is written. */
function namesSomething(address: string): boolean {
  try {
    return decodeURIComponent(address).search(ID) >= 0;
  } catch {
    // A "%" that means itself.
    return address.search(ID) >= 0;
  }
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
    ...Array.from(
      stored.matchAll(new RegExp(`${literally(address)}/([\\w-]+)`, 'gi')),
      ([, link]) => link!.toLowerCase(),
    ),
  ]),
];
const literally = (text: string): string => text.replaceAll(/[.:/]/g, String.raw`\$&`);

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
    const { hostname, protocol } = url;
    if (protocol !== 'mailto:' && (isNear(hostname) || hostname.endsWith(endOf(address)))) {
      return null;
    }
    return namesSomething(href) ? null : href;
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
/** What ends an address in a text. */
const ENDS = /[\s"'()<>[\]{},]/;

export interface Net {
  clean: (text: string) => string;
  /** As JSON, with every text in it cleaned. */
  toJson: (value: object) => string;
}

/**
 * The last net below everything else, for what somebody has written or pasted as words: an id that strangers must not know, and an address of his, become “…”. That of a page that is
 * public leads there instead. `known` are the ids of what belongs to the page itself.
 */
export function createNet(places: PublicPlaces, known: ReadonlySet<Id>): Net {
  const { address, isPublic } = places;
  const linkFor = createLinkFor(places);
  const end = endOf(address);
  const findings = new RegExp(`${literally(end)}|${ID.source}`, 'g');
  /** What to write for a word with such a finding in it. */
  const insteadOf = (word: string, found: string): string => {
    if (found !== end) return known.has(found) || isPublic(found) ? word : GONE;
    const url = URL.parse(/^https?:/i.test(word) ? word : `https://${word}`);
    const path = url && linkFor(url.href);
    if (!path) return GONE;
    return url.origin === address ? word : address + path;
  };
  const clean = (text: string): string => {
    let result = '';
    let at = 0;
    for (const { 0: found, index } of text.matchAll(findings)) {
      if (index < at) continue;
      let [start, stop] = [index, index + found.length];
      while (start > at && !ENDS.test(text[start - 1]!)) start--;
      while (stop < text.length && !ENDS.test(text[stop]!)) stop++;
      const word = text.slice(start, stop);
      const instead = insteadOf(word, found);
      if (instead === word) continue;
      result += text.slice(at, start) + instead;
      at = stop;
    }
    return result + text.slice(at);
  };

  /** Finds more than `findings`: in JSON, a line break is an "n" in front of the next word. */
  const hints = new RegExp(`${literally(end)}|${NAME}`, 'g');
  /** Takes only those texts out of the JSON in which something may be. To look at each of them would take most of the time that a request has. */
  const toJson = (value: object): string => {
    const json = JSON.stringify(value);
    let result = '';
    let at = 0;
    for (const { 0: found, index } of json.matchAll(hints)) {
      if (index < at || known.has(found)) continue;
      const start = quoteBefore(json, index);
      const stop = quoteAfter(json, index) + 1;
      const text = JSON.parse(json.slice(start, stop)) as string;
      result += json.slice(at, start) + JSON.stringify(clean(text));
      at = stop;
    }
    return result + json.slice(at);
  };
  return { clean, toJson };
}

/** Whether the quote there is one within a text. */
function isEscaped(json: string, at: number): boolean {
  let count = 0;
  while (json[at - 1 - count] === '\\') count++;
  return count % 2 === 1;
}
function quoteBefore(json: string, index: number): number {
  let at = json.lastIndexOf('"', index);
  while (isEscaped(json, at)) at = json.lastIndexOf('"', at - 1);
  return at;
}
function quoteAfter(json: string, index: number): number {
  let at = json.indexOf('"', index);
  while (isEscaped(json, at)) at = json.indexOf('"', at + 1);
  return at;
}

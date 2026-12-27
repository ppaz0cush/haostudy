import { z } from 'zod';
import { fromBase64Url, toBase64Url } from './password';

/** An AI, as it names itself to the server (`client_id`). */
export type AiClient =
  /** Its id is the address of its description, so whoever has that host vouches for it. */
  | { kind: 'described'; id: string; host: string }
  /** It has registered itself, which everybody can do with whatever he likes. Its id contains all that it has said. */
  | { kind: 'registered'; id: string; name: string | null; redirectUris: string[] };

const THIS_COMPUTER = ['localhost', '127.0.0.1', '[::1]'];
/** Names that lead to nothing public. */
const INTERNAL =
  /\.(local|localhost|localdomain|internal|intranet|private|corp|home|lan|test|arpa)$/;
/** A name with a dot, whose last part is no number. So it is no IP address either. */
const PUBLIC_HOST = /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/;
/** Only characters that everybody reads in the same way: the browser, the AI and the checks here. */
const PLAIN_ADDRESS = /^https?:\/\/[\x21-\x5b\x5d-\x7e]+$/;

function parse(address: string): URL | null {
  try {
    return new URL(address);
  } catch {
    return null;
  }
}

export const isOnThisComputer = (address: string): boolean =>
  THIS_COMPUTER.includes(parse(address)?.hostname ?? '');

/** Whether an AI may ask for its answer there: an address that nobody can listen to on the way, or a program on the user's own computer. */
export function isSafeRedirect(address: string): boolean {
  const url = parse(address);
  if (!url || !PLAIN_ADDRESS.test(address) || address.includes('#')) return false;
  if (url.username || url.password) return false;
  return url.protocol === 'https:' || isOnThisComputer(address);
}

function withoutPort(address: string): string {
  const url = new URL(address);
  url.port = '';
  return url.href;
}

/** Whether the AI has named this address before. A program on this computer takes any port that is free (RFC 8252). */
export const isNamed = (address: string, named: readonly string[]): boolean =>
  named.some(
    (one) =>
      one === address || (isOnThisComputer(one) && withoutPort(one) === withoutPort(address)),
  );

const LONGEST_NAME = 60;

/** Emojis are found first, because some are made of several characters of which one cannot be seen. */
const EMOJI_OR_HIDDEN = /(\p{RGI_Emoji})|[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gv;

/** What an AI says about itself, on one line and without anything that cannot be seen or that turns the words around it. */
export const toPlainLine = (text: string): string =>
  text.normalize('NFC').replace(/\s+/g, ' ').replace(EMOJI_OR_HIDDEN, '$1').trim();

/** What an AI calls itself. Null when nothing is left of it. */
export const cleanName = (name: string | null | undefined): string | null =>
  Array.from(toPlainLine(name ?? ''))
    .slice(0, LONGEST_NAME)
    .join('')
    .trim() || null;

const REGISTERED = 'reg_';
const registrationSchema = z.tuple([z.string().nullable()], z.string());

export const toClientId = (name: string | null, redirectUris: readonly string[]): string =>
  REGISTERED +
  toBase64Url(new TextEncoder().encode(JSON.stringify([cleanName(name), ...redirectUris])));

function readRegistration(id: string): AiClient | null {
  try {
    const text = new TextDecoder().decode(fromBase64Url(id.slice(REGISTERED.length)));
    const [name, ...redirectUris] = registrationSchema.parse(JSON.parse(text));
    // Anybody can write such an id himself, so what was checked when it was made is checked again.
    return { kind: 'registered', id, name: cleanName(name), redirectUris };
  } catch {
    return null;
  }
}

/** Who asks; null when that is not to be found out. */
export function readAiClient(id: string): AiClient | null {
  if (id.startsWith(REGISTERED)) return readRegistration(id);
  const url = parse(id);
  const isDescribed =
    url?.protocol === 'https:' &&
    // Written in one way only. That also excludes a port, a user name and a fragment.
    id === `https://${url.hostname}${url.pathname}${url.search}` &&
    url.pathname !== '/' &&
    PUBLIC_HOST.test(url.hostname) &&
    !INTERNAL.test(url.hostname);
  return isDescribed ? { kind: 'described', id, host: url.hostname } : null;
}

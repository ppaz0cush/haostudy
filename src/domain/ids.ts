import type { Id } from './entities/common';

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const LENGTH = 12;

/** Prefixes make ids self-describing in URLs, logs and backups. */
export type IdPrefix =
  | 'top'
  | 'cpt'
  | 'rlt'
  | 'rel'
  | 'doc'
  | 'att'
  | 'drw'
  | 'blk'
  | 'pag'
  | 'fld'
  | 'cho'
  | 'fol'
  | 'tbv'
  | 'res';

export function createId(prefix: IdPrefix): Id {
  const bytes = crypto.getRandomValues(new Uint8Array(LENGTH));
  let suffix = '';
  for (const byte of bytes) suffix += ALPHABET[byte % ALPHABET.length];
  return `${prefix}_${suffix}`;
}

/** The page of a concept. Its id follows from the concept, so everybody who starts writing at the same time, in the app or as a program, shares one text. */
export const documentIdFor = (ownerId: Id): Id => `doc_${ownerId}`;

export const nowIso = (): string => new Date().toISOString();

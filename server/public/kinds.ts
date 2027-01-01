import { sendPage } from '../render/send';
import { sendConcept } from './concept/send';
import type { Kind, KindName } from './types';

/**
 * Everything that can be public. Another kind is a word in `types.ts` and a line here, with a folder that says what strangers get. What ends it is a trigger of the database
 * (`0004_public_links.sql`), so that nobody can forget it: deleting the concept or the page, and putting the data aside that it is in.
 */
const KINDS: Readonly<Record<KindName, Kind>> = { concept: sendConcept, render: sendPage };

export const kindOf = (name: string): Kind | undefined =>
  Object.hasOwn(KINDS, name) ? KINDS[name as KindName] : undefined;

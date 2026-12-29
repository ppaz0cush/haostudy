import { DRAFT_PATH, spaceAt, type Space } from '@/domain';

/** The workspace that this page shows. Going to the other one loads the page anew, so it never changes. */
export const SPACE: Space = spaceAt(globalThis.location?.pathname ?? '/');
/** What comes before every path of the browser and of the API. */
export const BASE = SPACE === 'draft' ? DRAFT_PATH : '';
/** Nothing in Draft is practiced. Whatever is about questions, practice or revision asks this before it shows itself. */
export const HAS_QUESTIONS = SPACE === 'main';

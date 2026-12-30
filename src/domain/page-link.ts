import { normalizeText } from './queries/text';

/**
 * What stands in the address of a page of Render, which everybody can open who has it: https://render.…/kafka-ack. Render belongs to no workspace, and nothing
 * else in HaoStudy knows of its pages. Why: docs/decisions/0019-render.md
 */
const LONGEST = 100;

export const isPageLink = (text: string): boolean => /^[a-z0-9_-]{1,100}$/.test(text);

/** The link that a title or the name of a file makes. Empty when nothing of it can stand in an address, such as only emojis. */
export const toPageLink = (text: string): string =>
  normalizeText(text)
    .replaceAll(/[^a-z0-9_]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, LONGEST)
    .replace(/-+$/, '');

/** The same link, or with a number behind it when another page has it. */
export function freePageLink(wanted: string, taken: ReadonlySet<string>): string {
  let link = wanted;
  for (let number = 2; taken.has(link); number++) {
    const end = `-${number}`;
    link = wanted.slice(0, LONGEST - end.length) + end;
  }
  return link;
}

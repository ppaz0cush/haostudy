import { dirname, posix } from 'node:path';
import {
  arrowsIn,
  attachmentIdFromUrl,
  nodesIn,
  onOneLine,
  SPACES,
  type DrawingContent,
  type Id,
} from '@/domain';
import type { WorkspaceSnapshot } from '@/contract';
import type { Addresses, Page } from './page.ts';

/** Links that copy the address of the browser have the name of a server and of a workspace in front. */
const PAGE_OF_APP = new RegExp(
  String.raw`^(?:https?:\/\/[^/?#]+)?(?:\/(?:${SPACES.join('|')}))?(\/concepts\/[\w-]+)\/?(?:[?#].*)?$`,
);
/** Everything else, above all `javascript:`, must not run when somebody opens a backup. */
const HARMLESS = /^(https?|mailto|tel):/i;

/** Lets the pages of a backup refer to each other and to the files next to them. */
export function createAddresses(
  pages: ReadonlyMap<string, Page>,
  files: ReadonlyMap<Id, string>,
  drawings: WorkspaceSnapshot['drawings'],
  ending: 'md' | 'html',
): (page: Page) => Addresses {
  const seenFrom = ({ path }: Page, target: string) =>
    posix.relative(dirname(path), target).split('/').map(encode).join('/');
  const pageAt = (url: string) => pages.get(PAGE_OF_APP.exec(url)?.[1] ?? '');
  return (page) => ({
    title: (url) => pageAt(url)?.title ?? 'A question that does not exist any more',
    resolve(url) {
      const file = files.get(attachmentIdFromUrl(url) ?? '');
      if (file) return seenFrom(page, file);
      const target = pageAt(url);
      if (target) return seenFrom(page, `${target.path}.${ending}`);
      return HARMLESS.test(url) ? url : null;
    },
    drawing(id) {
      const drawing = drawings.find((candidate) => candidate.id === id);
      const picture = files.get(drawing?.preview?.attachmentId ?? '');
      return {
        picture: picture ? seenFrom(page, picture) : null,
        text: drawing?.content.plainText ?? '',
        notes: drawing ? notesIn(drawing.content) : [],
      };
    },
  });
}

const notesIn = (content: DrawingContent): { on: string; note: string }[] =>
  [...nodesIn(content), ...arrowsIn(content)].flatMap(({ text, note }) =>
    note ? [{ on: onOneLine(text), note }] : [],
  );

/** Markdown ends an address at a parenthesis. */
const encode = (name: string): string =>
  encodeURIComponent(name).replaceAll('(', '%28').replaceAll(')', '%29');

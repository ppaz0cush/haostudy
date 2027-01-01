import { create } from 'zustand';
import type { RenderPage } from '@/contract';
import { addRenderPage, isOutdated, replaceRenderPage, useRender } from '@/data/render';
import { createId, freePageLink, type Id } from '@/domain';
import { plural, reasonOf } from '@/shared/lib/format';
import { mapInParallel } from '@/shared/lib/parallel';
import { finishBeforeLeaving } from '@/shared/lib/unfinished';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { setPublic } from './page-actions';
import { readPages, type PageDraft } from './read-pages';

/** HTML that is on its way to the server, or has not arrived there. */
interface Upload {
  id: Id;
  title: string;
  /** Null while it is on its way. */
  problem: string | null;
  tryAgain: () => void;
}

/** What becomes of new pages whose link another one has: they take its place, get another link, or are left out. */
export type SameLinkChoice = 'replace' | 'keep-both' | 'leave-out';

interface Question {
  /** The pages that have the links already. */
  taken: readonly RenderPage[];
  /** Whether nothing else is about to be added. */
  isAboutAll: boolean;
  answer: (choice: SameLinkChoice) => void;
}

interface AddingState {
  uploads: readonly Upload[];
  question: Question | null;
}
export const useAdding = create<AddingState>()(() => ({ uploads: [], question: null }));

const showUpload = (upload: Upload): void =>
  useAdding.setState(({ uploads }) => ({
    uploads: [...uploads.filter(({ id }) => id !== upload.id), upload],
  }));

export const forgetUpload = (id: Id): void =>
  useAdding.setState(({ uploads }) => ({ uploads: uploads.filter((upload) => upload.id !== id) }));

const ask = (question: Omit<Question, 'answer'>): Promise<SameLinkChoice> =>
  new Promise((resolve) => {
    const answer = (choice: SameLinkChoice) => {
      useAdding.setState({ question: null });
      resolve(choice);
    };
    useAdding.setState({ question: { ...question, answer } });
  });

interface Job {
  /** Of the new page. The same when it is tried again: the server may have made the page, and only its answer was lost. */
  id: Id;
  draft: PageDraft;
  /** The page whose HTML it becomes. Everything else about that stays as the user has chosen it. */
  replaced?: RenderPage;
}

/** Returns the pages that have arrived. What has not stays in the list with the reason, and can be tried again. */
async function send(jobs: readonly Job[]): Promise<RenderPage[]> {
  const uploads = jobs.map(({ id, draft: { title } }) => ({
    id,
    title,
    problem: null,
    tryAgain: () => {},
  }));
  uploads.forEach(showUpload);
  const sending = mapInParallel(jobs, 4, async (job): Promise<RenderPage | null> => {
    const { id, draft, replaced } = job;
    const { html, ...details } = draft;
    try {
      const page = replaced
        ? await replaceRenderPage(replaced, html)
        : await addRenderPage(html, { id, ...details });
      forgetUpload(id);
      return page;
    } catch (error) {
      const tryAgain = () => {
        forgetUpload(id);
        void (isOutdated(error) ? addDrafts([draft]) : send([job]));
      };
      showUpload({ id, title: draft.title, problem: reasonOf(error), tryAgain });
      return null;
    }
  });
  finishBeforeLeaving(sending);
  const pages = (await sending).filter((page) => page !== null);
  const replacedIds = new Set(jobs.map(({ replaced }) => replaced?.id));
  announceNew(pages.filter(({ id }) => !replacedIds.has(id)));
  announceReplaced(pages.filter(({ id }) => replacedIds.has(id)));
  return pages;
}

function announceNew(pages: readonly RenderPage[]): void {
  const [page, ...others] = pages;
  if (!page) return;
  if (others.length > 0) {
    toast({
      id: 'access',
      title: `Added ${plural(pages.length, 'page')}`,
      description: 'Only you can open them, until you make them public.',
    });
    return;
  }
  toast({
    id: 'access',
    title: `Added “${page.title}”`,
    description: 'Only you can open it.',
    action: { label: 'Make public', onClick: () => void setPublic([page], true) },
  });
}

function announceReplaced(pages: readonly RenderPage[]): void {
  const [page, ...others] = pages;
  if (!page) return;
  toast({
    id: 'replaced',
    title: `Replaced ${others.length > 0 ? plural(pages.length, 'page') : `“${page.title}”`}`,
    description: pages.some(({ isPublic }) => isPublic)
      ? 'The link is the same as before, and everybody who has it can see this.'
      : 'The link is the same as before.',
  });
}

/** What becomes of each draft. The user decides when a page has its link already. */
async function decide(drafts: readonly PageDraft[]): Promise<Job[]> {
  const pages = useRender.getState().pages ?? [];
  const byLink = new Map(pages.map((page) => [page.link, page]));
  const taken = [...new Set(drafts.flatMap(({ link }) => byLink.get(link) ?? []))];
  const isAboutAll = drafts.every(({ link }) => byLink.has(link));
  const choice = taken.length > 0 ? await ask({ taken, isAboutAll }) : 'keep-both';
  const links = new Set(byLink.keys());
  return drafts.flatMap((draft): Job[] => {
    const id = createId('pag');
    const replaced = byLink.get(draft.link);
    if (replaced && choice === 'leave-out') return [];
    if (replaced && choice === 'replace') {
      // Only the first: another file that wants the same link gets one of its own, instead of being lost.
      byLink.delete(draft.link);
      return [{ id, draft, replaced }];
    }
    const link = freePageLink(draft.link, links);
    links.add(link);
    return [{ id, draft: { ...draft, link } }];
  });
}

let decided: Promise<unknown> = Promise.resolve();

async function addDrafts(drafts: readonly PageDraft[]): Promise<RenderPage[]> {
  // One after the other: a second question would take the place of the first, and nobody would answer that.
  const jobs = decided.then(() => decide(drafts));
  decided = jobs.catch(() => {});
  return send(await jobs);
}

/** Makes pages of files or of a text. Only he can open them then. Asks before one takes the place of another. */
export async function addFiles(files: readonly File[]): Promise<RenderPage[]> {
  const { drafts, problems } = await readPages(files);
  if (problems.length > 0) {
    toast({
      id: 'not-added',
      title: `${plural(problems.length, 'file')} not added`,
      description: problems.join(' '),
    });
  }
  return drafts.length > 0 ? addDrafts(drafts) : [];
}

/** Puts the HTML of a file in the place of that of a page, whatever the file is called. */
export async function replaceWith(page: RenderPage, file: File): Promise<void> {
  const { drafts, problems } = await readPages([file]);
  const [draft] = drafts;
  if (!draft) {
    toast({ title: `“${page.title}” was not replaced`, description: problems[0] });
    return;
  }
  const isSure = await confirm({
    title: `Replace the HTML of “${page.title}”?`,
    description: `${page.isPublic ? 'Everybody who has the link sees' : 'Its link shows'} “${file.name}” then. What is there now is gone for good, but not what you have ticked there.`,
    confirmLabel: 'Replace',
    danger: true,
  });
  if (!isSure) return;
  await send([{ id: createId('pag'), draft: { ...draft, title: page.title }, replaced: page }]);
}

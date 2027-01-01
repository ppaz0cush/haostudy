import { create } from 'zustand';
import { persistence } from '@/data';
import { BASES } from '@/domain';
import { RENDER_PATH, TAB, type Tab } from '@/shared/config/space';
import { whenFinished } from '@/shared/lib/unfinished';
import { toast } from '@/shared/ui/toast';

/** The workspaces, and Render, which is none but lies beside them. */
export const WORKSPACES: Readonly<Record<Tab, { name: string; path: string }>> = {
  main: { name: 'Main', path: BASES.main.pages },
  draft: { name: 'Draft', path: BASES.draft.pages },
  wiki: { name: 'Wiki', path: BASES.wiki.pages },
  tech: { name: 'Tech', path: BASES.tech.pages },
  life: { name: 'Life', path: BASES.life.pages },
  render: { name: 'Render', path: RENDER_PATH },
};
/** Where the keys lead: to Draft or the Wiki, and from there back to the main workspace. */
export const VIA_DRAFT_KEYS: Tab = TAB === 'draft' ? 'main' : 'draft';
/** Tech and Life are two of a pair, so the keys for Draft lead from one to the other there. */
export const OTHER_NEW_SPACE: Tab = TAB === 'tech' ? 'life' : 'tech';
export const VIA_WIKI_KEYS: Tab = TAB === 'wiki' ? 'main' : 'wiki';

/** The one that the user has chosen last. Already the other one while this page is still being left, so that he sees that it was heard. */
export const useChosenWorkspace = create<{ space: Tab }>()(() => ({ space: TAB }));
// The browser may keep this page as it is, and show it again when he goes back.
window.addEventListener('pageshow', () => useChosenWorkspace.setState({ space: TAB }));

/** Where this tab was in each workspace, so that going back and forth does not lose the place. */
const placeIn = (space: Tab) => `haostudy:place:${space}`;

/** Whether everything is on the server. What is not would wait in this browser until somebody opens this workspace here again. */
async function saveEverything(): Promise<boolean> {
  await whenFinished();
  return persistence.flush();
}

const isReachable = (address: string): Promise<boolean> =>
  fetch(address, { cache: 'no-store' }).then(
    ({ ok }) => ok,
    () => false,
  );

/** Goes to another one, which loads the page anew. Without a connection that would fail, and this page would be gone as well. */
export async function switchWorkspace(space: Tab): Promise<void> {
  if (useChosenWorkspace.getState().space === space) return;
  useChosenWorkspace.setState({ space });
  const target = sessionStorage.getItem(placeIn(space)) ?? WORKSPACES[space].path;
  const [isSaved, isThere] = await Promise.all([saveEverything(), isReachable(target)]);
  if (!isSaved || !isThere) {
    useChosenWorkspace.setState({ space: TAB });
    toast({
      title: `${WORKSPACES[space].name} could not be opened`,
      description: isThere
        ? 'Something here is not saved yet. Nothing is lost: it stays here, and is tried again.'
        : 'It needs a connection to the server. You can go on working here.',
    });
    return;
  }
  const { pathname, search, hash } = window.location;
  sessionStorage.setItem(placeIn(TAB), pathname + search + hash);
  window.location.assign(target);
  // Still here: the browser has asked whether to leave what is not saved, and he has said no.
  setTimeout(() => useChosenWorkspace.setState({ space: TAB }), 3000);
}

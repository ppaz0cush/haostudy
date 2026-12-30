import { create } from 'zustand';
import { persistence } from '@/data';
import { DRAFT_PATH } from '@/domain';
import { SPACE, WIKI_PATH, type AppSpace } from '@/shared/config/space';
import { whenFinished } from '@/shared/lib/unfinished';
import { toast } from '@/shared/ui/toast';

export const WORKSPACES: Readonly<Record<AppSpace, { name: string; path: string }>> = {
  main: { name: 'Main', path: '/' },
  draft: { name: 'Draft', path: DRAFT_PATH },
  wiki: { name: 'Wiki', path: WIKI_PATH },
};
/** Where the keys lead: to Draft or the Wiki, and from there back to the main one. */
export const VIA_DRAFT_KEYS: AppSpace = SPACE === 'draft' ? 'main' : 'draft';
export const VIA_WIKI_KEYS: AppSpace = SPACE === 'wiki' ? 'main' : 'wiki';

/** The one that the user has chosen last. Already the other one while this page is still being left, so that he sees that it was heard. */
export const useChosenWorkspace = create<{ space: AppSpace }>()(() => ({ space: SPACE }));
// The browser may keep this page as it is, and show it again when he goes back.
window.addEventListener('pageshow', () => useChosenWorkspace.setState({ space: SPACE }));

/** Where this tab was in each workspace, so that going back and forth does not lose the place. */
const placeIn = (space: AppSpace) => `haostudy:place:${space}`;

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

/** Goes to another workspace, which loads the page anew. Without a connection that would fail, and this page would be gone as well. */
export async function switchWorkspace(space: AppSpace): Promise<void> {
  if (useChosenWorkspace.getState().space === space) return;
  useChosenWorkspace.setState({ space });
  const target = sessionStorage.getItem(placeIn(space)) ?? WORKSPACES[space].path;
  const [isSaved, isThere] = await Promise.all([saveEverything(), isReachable(target)]);
  if (!isSaved || !isThere) {
    useChosenWorkspace.setState({ space: SPACE });
    toast({
      title: `${WORKSPACES[space].name} could not be opened`,
      description: isThere
        ? 'Something here is not saved yet. Nothing is lost: it stays here, and is tried again.'
        : 'It needs a connection to the server. You can go on working here.',
    });
    return;
  }
  const { pathname, search, hash } = window.location;
  sessionStorage.setItem(placeIn(SPACE), pathname + search + hash);
  window.location.assign(target);
}

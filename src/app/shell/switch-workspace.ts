import { create } from 'zustand';
import { persistence } from '@/data';
import { BASES, type Space } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { whenFinished } from '@/shared/lib/unfinished';
import { toast } from '@/shared/ui/toast';

export const WORKSPACES: Readonly<Record<Space, { name: string; path: string }>> = {
  main: { name: 'Main', path: BASES.main.pages },
  draft: { name: 'Draft', path: BASES.draft.pages },
};
export const OTHER: Space = SPACE === 'draft' ? 'main' : 'draft';

/** The one that the user has chosen last. Already the other one while this page is still being left, so that he sees that it was heard. */
export const useChosenWorkspace = create<{ space: Space }>()(() => ({ space: SPACE }));
// The browser may keep this page as it is, and show it again when he goes back.
window.addEventListener('pageshow', () => useChosenWorkspace.setState({ space: SPACE }));

/** Where this tab was in each workspace, so that going back and forth does not lose the place. */
const placeIn = (space: Space) => `haostudy:place:${space}`;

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

/** Goes to the other workspace, which loads the page anew. Without a connection that would fail, and this page would be gone as well. */
export async function switchWorkspace(): Promise<void> {
  if (useChosenWorkspace.getState().space === OTHER) return;
  useChosenWorkspace.setState({ space: OTHER });
  const target = sessionStorage.getItem(placeIn(OTHER)) ?? WORKSPACES[OTHER].path;
  const [isSaved, isThere] = await Promise.all([saveEverything(), isReachable(target)]);
  if (!isSaved || !isThere) {
    useChosenWorkspace.setState({ space: SPACE });
    toast({
      title: `${WORKSPACES[OTHER].name} could not be opened`,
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

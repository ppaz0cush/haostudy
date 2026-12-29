import { persistence } from '@/data';
import { DRAFT_PATH, type Space } from '@/domain';
import { SPACE } from '@/shared/config/space';
import { toast } from '@/shared/ui/toast';

export const WORKSPACES: Readonly<Record<Space, { name: string; path: string }>> = {
  main: { name: 'Main', path: '/' },
  draft: { name: 'Draft', path: DRAFT_PATH },
};
export const OTHER: Space = SPACE === 'draft' ? 'main' : 'draft';

/** Where this tab was in each workspace, so that going back and forth does not lose the place. */
const placeIn = (space: Space) => `haostudy:place:${space}`;

let isLeaving = false;
/**
 * Goes to the other workspace, which loads the page anew. Everything is saved before: what is not would wait in this browser until somebody opens this workspace here
 * again. Without a connection, the other one could not be opened, and this page would be gone as well.
 */
export async function switchWorkspace(): Promise<void> {
  if (isLeaving) return;
  isLeaving = true;
  const { pathname, search, hash } = window.location;
  const target = sessionStorage.getItem(placeIn(OTHER)) ?? WORKSPACES[OTHER].path;
  const [isSaved, isReachable] = await Promise.all([
    persistence.flush(),
    fetch(target, { cache: 'no-store' }).then(
      ({ ok }) => ok,
      () => false,
    ),
  ]);
  isLeaving = false;
  if (!isSaved || !isReachable) {
    toast({
      title: `${WORKSPACES[OTHER].name} could not be opened`,
      description: isReachable
        ? 'Something here is not saved yet. Nothing is lost: it stays here, and is tried again.'
        : 'It needs a connection to the server. You can go on working here.',
    });
    return;
  }
  sessionStorage.setItem(placeIn(SPACE), pathname + search + hash);
  window.location.assign(target);
}

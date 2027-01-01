import { Copy, Globe, GlobeLock } from 'lucide-react';
import { useEffect } from 'react';
import {
  drawsConcepts,
  loadSharing,
  publicLinkOf,
  shareConcept,
  stopSharing,
  useEntities,
  useIsShared,
  useSharing,
} from '@/data';
import type { Concept, Id } from '@/domain';
import { followWithMiddleButton, setPublicAddress } from '@/navigation';
import { useRecheck } from '@/shared/hooks/use-recheck';
import { plural, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import type { MenuEntry, MenuItem } from '@/shared/ui/menu-types';
import { openMenu } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { nameOf } from './concept-name';

const nothing = () => {};

const copy = (link: string): Promise<boolean> =>
  navigator.clipboard.writeText(link).then(
    () => true,
    () => false,
  );

const IF_IT_WAS = 'If it was shared after all, “Shared” appears at the top of its page.';

async function share(concept: Concept): Promise<void> {
  const name = `“${nameOf(concept)}”`;
  try {
    const { link, hasCropped } = await shareConcept(concept.id);
    const isCopied = await copy(link);
    toast({
      id: 'sharing',
      title: isCopied ? `Link to ${name} copied` : `${name} is shared`,
      description: `Everybody who has the link can read this page without a password, also what you write there later.${drawsConcepts(concept.id) ? ' A graph or mindmap on it also shows every line between its concepts, with its note, wherever you draw it.' : ''}${hasCropped ? ' Of a picture that is cropped in a drawing, somebody who knows how can also see the rest.' : ''}`,
    });
  } catch (error) {
    // The answer can have been lost on its way back.
    void loadSharing().catch(nothing);
    toast({
      id: 'sharing',
      title: `${name} could not be shared`,
      description: `${reasonOf(error)} ${IF_IT_WAS}`,
    });
  }
}

async function copyPublicLink({ id }: Concept): Promise<void> {
  const isCopied = await copy(publicLinkOf(id));
  toast({
    id: 'sharing',
    title: isCopied ? 'Link copied' : 'The browser has not allowed to copy it',
    description: isCopied ? 'Everybody who has it can read this page.' : publicLinkOf(id),
  });
}

async function stop(concept: Concept): Promise<void> {
  const name = `“${nameOf(concept)}”`;
  try {
    await stopSharing(concept.id);
    toast({
      id: 'sharing',
      title: `${name} is private again`,
      description: 'Its link leads nowhere now. When you share it again, the same link works.',
      action: { label: 'Share again', onClick: () => void share(concept) },
    });
  } catch (error) {
    toast({ id: 'sharing', title: `${name} is still shared`, description: reasonOf(error) });
  }
}

const sharedEntries = (concept: Concept): MenuItem[] => [
  { label: 'Copy link', icon: Copy, onSelect: () => void copyPublicLink(concept) },
  { label: 'Stop sharing', icon: GlobeLock, onSelect: () => void stop(concept) },
];

/** For the menu of a concept. */
export const sharingEntry = (concept: Concept): MenuEntry =>
  useSharing.getState().conceptIds.has(concept.id)
    ? { type: 'submenu', label: 'Shared', icon: Globe, items: sharedEntries(concept) }
    : { label: 'Share', icon: Globe, onSelect: () => void share(concept) };

/** At the top of a page that everybody can read, so that he knows it while he writes. */
export function SharedButton({ concept }: { concept: Concept }) {
  if (!useIsShared(concept.id)) return null;
  return (
    <Button
      variant="ghost"
      icon={Globe}
      aria-haspopup="menu"
      title="Everybody who has the link can read this page"
      onClick={({ currentTarget }) => openMenu(currentTarget, sharedEntries(concept))}
      className="text-fg-muted"
    >
      Shared
    </Button>
  );
}

/** Knows what is shared as long as the app is open, and says when something is not any more that he has not ended himself. */
export function SharingHost(): null {
  const privateAgain = useSharing((state) => state.privateAgain);
  // Without a connection, nobody can share anything either, and the next look at it comes by itself.
  useEffect(() => void loadSharing().catch(nothing), []);
  useRecheck(() => void loadSharing().catch(nothing));
  // From then on, links to pages of Render go through the app, which can open those that are private.
  const address = useSharing((state) => state.address);
  useEffect(() => setPublicAddress(address), [address]);
  useEffect(() => {
    document.addEventListener('auxclick', followWithMiddleButton);
    return () => document.removeEventListener('auxclick', followWithMiddleButton);
  }, []);
  useEffect(() => {
    if (privateAgain.length === 0) return;
    useSharing.setState({ privateAgain: [] });
    toast({ id: 'sharing', title: sayPrivate(privateAgain), description: WAS_SHARED });
  }, [privateAgain]);
  return null;
}

const WAS_SHARED =
  'Before it was deleted, others could read it. Share it again if they should: the link is the same.';

function sayPrivate(ids: readonly Id[]): string {
  const concept = ids.length === 1 && useEntities.getState().concepts.get(ids[0]!);
  return concept
    ? `“${nameOf(concept)}” is private now`
    : `${plural(ids.length, 'concept')} are private now`;
}

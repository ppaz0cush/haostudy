import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { useAdding } from './add-pages';

function sayReplaced(isOne: boolean, isPublic: boolean): string {
  if (isOne) {
    return isPublic
      ? 'Replace it, and everybody who has the link sees the new HTML.'
      : 'Replace it, and its link shows the new HTML, only to you.';
  }
  return isPublic
    ? 'Replace them, and everybody who has the link of one that is public sees the new HTML.'
    : 'Replace them, and their links show the new HTML, only to you.';
}

/** Asks before something new takes the place of a page, because nothing brings that back. */
export function SameLinkDialog() {
  const question = useAdding((state) => state.question);
  if (!question) return null;
  const { taken, isAboutAll, answer } = question;
  const isOne = taken.length === 1;
  const isPublic = taken.some((page) => page.isPublic);
  return (
    <Dialog
      open
      onOpenChange={() => answer('leave-out')}
      title={isOne ? 'There is a page with this link' : `${taken.length} links are taken`}
      description={`${sayReplaced(isOne, isPublic)} What is there now is gone for good, but not what you have ticked there.`}
      footer={
        <>
          <Button onClick={() => answer('leave-out')}>
            {isAboutAll ? 'Cancel' : `Leave ${isOne ? 'it' : 'them'} out`}
          </Button>
          <Button onClick={() => answer('keep-both')}>{isOne ? 'Keep both' : 'Keep all'}</Button>
          <Button variant="primary" autoFocus onClick={() => answer('replace')}>
            Replace {isOne ? '' : plural(taken.length, 'page')}
          </Button>
        </>
      }
    >
      <ul className="min-h-0 overflow-y-auto px-4 py-1">
        {taken.map(({ id, title, link }) => (
          <li key={id} className="py-0.5 wrap-anywhere">
            <span className="font-medium">{title}</span>{' '}
            <span className="text-fg-muted">/{link}</span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

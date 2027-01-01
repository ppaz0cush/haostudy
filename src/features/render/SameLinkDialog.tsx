import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { useAdding } from './add-pages';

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
      description={`Replace ${isOne ? 'it' : 'them'}, and ${isOne ? 'its link shows' : 'their links show'} the new HTML${isPublic ? `, which everybody can see then who has ${isOne ? 'it' : 'the link of one that is public'}` : ''}. What is there now is gone for good.`}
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

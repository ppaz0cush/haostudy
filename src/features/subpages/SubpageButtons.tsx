import { FileMinus, Files } from 'lucide-react';
import type { Id, Subpage, SubpageScope } from '@/domain';
import { Button } from '@/shared/ui/Button';
import { subpageActions } from './subpage-actions';

interface SubpageButtonsProps {
  scope: SubpageScope;
  ids: readonly Id[];
  /** The page that they are shown on. */
  subpage?: Subpage | undefined;
}

/** For several selected rows of a table. */
export function SubpageButtons({ scope, ids, subpage }: SubpageButtonsProps) {
  return (
    <>
      <Button
        size="sm"
        icon={Files}
        onClick={(event) => subpageActions.choose(scope, event.currentTarget, ids)}
      >
        Add to page
      </Button>
      {subpage && (
        <Button size="sm" icon={FileMinus} onClick={() => subpageActions.takeOff(ids, subpage)}>
          Remove from page
        </Button>
      )}
    </>
  );
}

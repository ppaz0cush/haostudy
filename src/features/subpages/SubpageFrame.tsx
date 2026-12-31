import { Ellipsis, File } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useEntities } from '@/data';
import type { Subpage, SubpageScope } from '@/domain';
import { TrashLink } from '@/features/history';
import { routes } from '@/navigation';
import { IS_WIKI } from '@/shared/config/space';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { PLACES } from './places';
import { subpageActions } from './subpage-actions';
import { subpageMenu } from './subpage-menu';

interface SubpageFrameProps {
  scope: SubpageScope;
  /** The table, with everything or with what is on this page. It starts anew for each of them. */
  children: (subpage: Subpage | undefined) => ReactNode;
}

/** A main page, or one that the user has put into it, with its name above the table. Which one, says the address. */
export function SubpageFrame({ scope, children }: SubpageFrameProps) {
  const { subpageId } = useParams();
  const found = useEntities((state) => state.subpages.get(subpageId ?? ''));
  const subpage = found?.scope === scope ? found : undefined;
  const { name } = PLACES[scope];
  useDocumentTitle(subpage?.name ?? name);
  if (subpageId && !subpage) {
    return (
      <EmptyState
        icon={File}
        title="This page no longer exists"
        description={`What was on it is still in ${name}.`}
        action={!IS_WIKI && <TrashLink />}
        className="flex-1"
      />
    );
  }
  return (
    <Fragment key={subpageId ?? 'all'}>
      {subpage && <SubpageHeader subpage={subpage} />}
      {children(subpage)}
    </Fragment>
  );
}

function SubpageHeader({ subpage }: { subpage: Subpage }) {
  const navigate = useNavigate();
  const parent = useEntities((state) => state.subpages.get(subpage.parentId ?? ''));
  const above = [
    PLACES[subpage.scope],
    ...(parent ? [{ path: routes.subpage(parent), name: parent.name }] : []),
  ];
  return (
    <PageHeader
      title={
        <nav aria-label="Where this page is" className="flex min-w-0 items-center gap-1.5 text-lg">
          {above.map(({ path, name }) => (
            <span key={path} className="flex min-w-0 items-center gap-1.5 text-fg-faint">
              <Link to={path} className="truncate hover:text-fg hover:underline">
                {name}
              </Link>
              <span aria-hidden>/</span>
            </span>
          ))}
          <div className="max-w-96 min-w-24">
            <InlineEdit
              label="Page name"
              value={subpage.name}
              required
              onCommit={(name) => subpageActions.rename(subpage.id, name)}
              className="font-semibold"
            />
          </div>
        </nav>
      }
      actions={
        <IconButton
          icon={Ellipsis}
          label="Page actions"
          onClick={({ currentTarget: anchor }) =>
            openMenu(
              anchor,
              subpageMenu(subpage, anchor, {
                open: (created) => void navigate(routes.subpage(created)),
                onDeleted: () => void navigate(above.at(-1)!.path),
              }),
            )
          }
        />
      }
    />
  );
}

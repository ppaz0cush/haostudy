import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { Link, useMatch, useNavigate } from 'react-router';
import { useEntities } from '@/data';
import { onOneLine, subpagesIn, type Id, type Subpage, type SubpageScope } from '@/domain';
import { openNewSubpage, subpageMenu } from '@/features/subpages';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import type { AppPage } from './pages';
import { setScopeExpanded, setSubpageExpanded, useShell } from './shell-store';

/** The page that is shown, if it is one that the user has made. */
export function useCurrentSubpage(): Subpage | undefined {
  const match = useMatch('/:main/pages/:id');
  const subpage = useEntities((state) => state.subpages.get(match?.params.id ?? ''));
  return subpage && routes.subpage(subpage) === match?.pathname ? subpage : undefined;
}

/** A main page, such as Knowledge, the pages that the user has put into it, and those in these. */
interface SubpageLinksProps {
  page: AppPage;
  scope: SubpageScope;
  /** What is shown has its own place in the sidebar, although its address is below this page. */
  isElsewhere: boolean;
}

export function SubpageLinks({ page, scope, isElsewhere }: SubpageLinksProps) {
  const navigate = useNavigate();
  const all = useEntities((state) => state.subpages);
  const { foldedScopes, expandedSubpages } = useShell();
  const shown = useCurrentSubpage();
  const current = shown?.scope === scope ? shown : undefined;
  const currentId = current?.id;
  const isWithin = useMatch({ path: page.path, end: false }) !== null;
  // Whoever comes from somewhere else, for example from Ctrl+K, sees where he is. It can be folded again after that.
  const parentId = current?.parentId;
  useEffect(() => {
    if (currentId && parentId !== undefined) unfold(scope, parentId);
  }, [scope, currentId, parentId]);
  const childrenOf = (id: Id | null) => subpagesIn(all.values(), { scope, parentId: id });
  const isExpanded = (id: Id) => expandedSubpages.includes(id);
  const Icon = page.icon;

  const show = (subpage: Subpage) => void navigate(routes.subpage(subpage));

  const renderRow = (subpage: Subpage, level: 1 | 2): ReactNode => {
    const { id } = subpage;
    const name = onOneLine(subpage.name);
    const children = level === 1 ? childrenOf(id) : [];
    const isOpen = children.length > 0 && isExpanded(id);
    // Whoever has folded it still sees where he is.
    const isCurrent = id === currentId || (!isOpen && current?.parentId === id);
    return (
      <li key={id}>
        <Row
          level={level}
          to={routes.subpage(subpage)}
          label={name}
          isCurrent={isCurrent}
          before={
            children.length > 0 ? (
              <Toggle
                label={`Pages in ${name}`}
                isOpen={isOpen}
                onToggle={() => setSubpageExpanded(id, !isOpen)}
              />
            ) : (
              <span className="w-5.5 shrink-0" />
            )
          }
          after={
            level === 1 && (
              <IconButton
                icon={Plus}
                size="sm"
                label={`New page in ${name}`}
                // The keyboard has the menu, and does not have to pass twice as many places.
                tabIndex={-1}
                onClick={(event) =>
                  openNewSubpage(event.currentTarget, { scope, parentId: id }, show)
                }
                className="opacity-0 group-hover:opacity-100 aria-expanded:opacity-100"
              />
            )
          }
          onContextMenu={(event) => {
            event.preventDefault();
            const anchor = placeOf(event);
            openMenu(
              anchor,
              subpageMenu(subpage, anchor, {
                open: show,
                onMoved: (target) => unfold(scope, target),
              }),
            );
          }}
        />
        {isOpen && <ul>{children.map((child) => renderRow(child, 2))}</ul>}
      </li>
    );
  };

  const first = childrenOf(null);
  const isOpen = first.length > 0 && !foldedScopes.includes(scope);
  return (
    <>
      <Row
        level={0}
        to={page.path}
        label={page.label}
        isCurrent={current ? !isOpen : isWithin && !isElsewhere}
        before={<Icon size={15} aria-hidden className="mr-2 ml-2 shrink-0" />}
        after={
          <>
            <IconButton
              icon={Plus}
              size="sm"
              label={`New page in ${page.label}`}
              onClick={(event) =>
                openNewSubpage(event.currentTarget, { scope, parentId: null }, show)
              }
              className="text-fg-faint"
            />
            {first.length > 0 && (
              <Toggle
                label={`Pages in ${page.label}`}
                isOpen={isOpen}
                onToggle={() => setScopeExpanded(scope, !isOpen)}
              />
            )}
          </>
        }
      />
      {isOpen && (
        <ul aria-label={`Pages in ${page.label}`}>
          {first.map((subpage) => renderRow(subpage, 1))}
        </ul>
      )}
    </>
  );
}

/** Shows what is in this page, or in the main page itself (null). */
const unfold = (scope: SubpageScope, parentId: Id | null): void => {
  setScopeExpanded(scope, true);
  if (parentId) setSubpageExpanded(parentId, true);
};

/** At the pointer, or below the link when the menu was opened with the keyboard. */
const placeOf = ({ clientX: x, clientY: y, currentTarget }: MouseEvent) =>
  x > 0 || y > 0 ? { x, y } : currentTarget;

interface RowProps {
  level: 0 | 1 | 2;
  to: string;
  label: string;
  isCurrent: boolean;
  before: ReactNode;
  after: ReactNode;
  onContextMenu?: (event: MouseEvent) => void;
}

function Row({ level, to, label, isCurrent, before, after, onContextMenu }: RowProps) {
  const row = useRef<HTMLDivElement>(null);
  // Only when it becomes the current one, so that nobody is taken back while looking for another.
  useEffect(() => {
    if (isCurrent) row.current?.scrollIntoView({ block: 'nearest' });
  }, [isCurrent]);
  return (
    <div
      ref={row}
      onContextMenu={onContextMenu}
      style={{ paddingLeft: level === 0 ? 0 : 8 + (level - 1) * 14 }}
      className={cn(
        'group flex h-7 shrink-0 items-center rounded-md pr-0.5 text-fg-muted hover:bg-hover hover:text-fg',
        isCurrent && 'bg-active font-medium text-fg',
      )}
    >
      {before}
      <Link
        to={to}
        title={level > 0 ? label : undefined}
        aria-current={isCurrent ? 'page' : undefined}
        className="flex h-full min-w-0 flex-1 items-center rounded-md"
      >
        <span className="truncate">{label}</span>
      </Link>
      {after}
    </div>
  );
}

function Toggle({
  label,
  isOpen,
  onToggle,
}: {
  label: string;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const Chevron = isOpen ? ChevronDown : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      aria-expanded={isOpen}
      onClick={onToggle}
      className="flex size-5.5 shrink-0 items-center justify-center rounded-md text-fg-faint hover:bg-hover hover:text-fg"
    >
      <Chevron size={13} aria-hidden />
    </button>
  );
}

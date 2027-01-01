import { GraduationCap } from 'lucide-react';
import { NavLink } from 'react-router';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { Tooltip } from '@/shared/ui/Tooltip';
import { usePractice } from './running-practice';

/** The way back to a practice that is going on, at the bottom of the sidebar, where it moves nothing. Nothing at all when none is, or when its last concept was rated. */
export function RunningPracticeLink({ iconOnly = false }: { iconOnly?: boolean }) {
  const running = usePractice((state) => state.running);
  if (!running?.conceptIds[running.index]) return null;
  const { title, index, conceptIds } = running;
  const place = `${index + 1} of ${conceptIds.length}`;
  const text = `Practice: ${title}, ${place}`;
  const link = (
    <NavLink
      to={routes.practice}
      aria-label={text}
      title={iconOnly ? undefined : text}
      className={({ isActive }) =>
        cn(
          'flex h-7 shrink-0 items-center rounded-md text-fg-muted hover:bg-hover hover:text-fg',
          iconOnly ? 'w-7 justify-center' : 'mx-2 mb-1.5 gap-2 px-2',
          isActive && 'bg-active text-fg',
        )
      }
    >
      <GraduationCap size={iconOnly ? 16 : 15} aria-hidden className="shrink-0" />
      {!iconOnly && (
        <>
          <span className="min-w-0 flex-1 truncate">Practice: {title}</span>
          <span className="shrink-0 text-xs text-fg-faint tabular-nums">{place}</span>
        </>
      )}
    </NavLink>
  );
  if (!iconOnly) return link;
  return (
    <Tooltip label={text} side="right">
      {link}
    </Tooltip>
  );
}

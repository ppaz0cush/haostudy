import { Folder } from 'lucide-react';
import { NavLink } from 'react-router';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';

/** The part of the sidebar that belongs to the user: his folders. Package A builds it. */
export const FolderSection = () => (
  <NavLink
    to={routes.start}
    className={({ isActive }) =>
      cn(
        'flex h-7 shrink-0 items-center gap-2 rounded-md px-2 text-fg-muted hover:bg-hover hover:text-fg',
        isActive && 'bg-active font-medium text-fg',
      )
    }
  >
    <Folder size={15} aria-hidden />
    Everything
  </NavLink>
);

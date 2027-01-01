import { Moon, PanelLeft, Search, Sun } from 'lucide-react';
import { NavLink } from 'react-router';
import { DraftActions } from '@/features/draft';
import { TemplateLinks } from '@/features/knowledge';
import { RunningPracticeLink } from '@/features/practice';
import { BackupReminder, UpdateNotice } from '@/features/settings';
import { FolderSection } from '@/features/tables';
import { IS_NEW, IS_PRACTICED, IS_WIKI, SPACE } from '@/shared/config/space';
import { UI } from '@/shared/config/ui-config';
import { cn } from '@/shared/lib/cn';
import { setPreferences, useResolvedTheme } from '@/shared/preferences';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import { ResizeHandle } from '@/shared/ui/ResizeHandle';
import { Tooltip } from '@/shared/ui/Tooltip';
import { MAIN_PAGES, OTHER_PAGES, type AppPage } from './pages';
import { SaveIndicator } from './SaveIndicator';
import { SubpageLinks } from './SubpageLinks';
import { toggleSidebar, useDialogs, useShell } from './shell-store';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

const ITEM =
  'flex h-7 shrink-0 items-center gap-2 rounded-md px-2 text-fg-muted hover:bg-hover hover:text-fg';
const itemClass = ({ isActive }: { isActive: boolean }) =>
  cn(ITEM, isActive && 'bg-active font-medium text-fg');

export function Sidebar() {
  const { sidebarCollapsed, sidebarWidth } = useShell();
  const theme = useResolvedTheme();
  const themeButton = (
    <IconButton
      icon={theme === 'dark' ? Sun : Moon}
      label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
      onClick={() => setPreferences({ theme: theme === 'dark' ? 'light' : 'dark' })}
    />
  );
  const openSearch = () => useDialogs.setState({ open: 'palette' });

  if (sidebarCollapsed) {
    return (
      <nav
        aria-label="Main"
        className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-line bg-panel py-2"
      >
        <IconButton
          icon={PanelLeft}
          label="Expand sidebar"
          shortcut={SHORTCUTS.toggleSidebar.keys}
          onClick={toggleSidebar}
        />
        <WorkspaceSwitcher iconOnly />
        <IconButton
          icon={Search}
          label="Search"
          shortcut={SHORTCUTS.search.keys}
          onClick={openSearch}
        />
        {MAIN_PAGES.map((page) => (
          <IconLink key={page.path} page={page} side="right" />
        ))}
        {SPACE === 'draft' && <DraftActions iconOnly />}
        <div className="mt-auto flex flex-col items-center gap-1">
          {IS_PRACTICED && <RunningPracticeLink iconOnly />}
          <UpdateNotice iconOnly />
          {/* Each workspace has backups of its own. The app only reminds of those of the main one. */}
          {SPACE === 'main' && <BackupReminder iconOnly />}
          <span className="flex h-7 items-center">
            <SaveIndicator iconOnly />
          </span>
          {themeButton}
          {OTHER_PAGES.map((page) => (
            <IconLink key={page.path} page={page} side="right" />
          ))}
        </div>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Main"
      style={{ width: sidebarWidth }}
      className="relative flex shrink-0 flex-col border-r border-line bg-panel"
    >
      <div className="flex h-11 shrink-0 items-center justify-between pr-1.5 pl-2">
        <WorkspaceSwitcher />
        <IconButton
          icon={PanelLeft}
          label="Collapse sidebar"
          shortcut={SHORTCUTS.toggleSidebar.keys}
          onClick={toggleSidebar}
        />
      </div>
      <div className="px-2 pb-1.5">
        <button
          type="button"
          onClick={openSearch}
          className="flex h-7.5 w-full items-center gap-2 rounded-md border border-line px-2 text-left text-fg-faint hover:bg-hover"
        >
          <Search size={14} aria-hidden />
          <span className="flex-1">Search</span>
          <span className="text-xs">{formatShortcut(SHORTCUTS.search.keys)}</span>
        </button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-2 pb-3">
        {IS_NEW ? <FolderSection /> : <MainPages />}
        {SPACE === 'draft' && <DraftActions />}
        {IS_WIKI && <TemplateLinks />}
      </div>
      {IS_PRACTICED && <RunningPracticeLink />}
      <UpdateNotice />
      {SPACE === 'main' && <BackupReminder />}
      <div className="flex h-10 shrink-0 items-center border-t border-line pr-1.5 pl-3.5">
        <span className="flex-1 whitespace-nowrap">
          <SaveIndicator />
        </span>
        {themeButton}
        {OTHER_PAGES.map((page) => (
          <IconLink key={page.path} page={page} side="top" />
        ))}
      </div>
      <ResizeHandle
        label="Resize sidebar"
        edge="right"
        width={sidebarWidth}
        min={UI.sidebar.min}
        max={UI.sidebar.max}
        defaultWidth={UI.sidebar.width}
        onResize={(width) => useShell.setState({ sidebarWidth: width })}
      />
    </nav>
  );
}

const MainPages = () =>
  MAIN_PAGES.map((page) => {
    const { path, label, icon: Icon, scope } = page;
    if (scope) return <SubpageLinks key={path} page={page} scope={scope} />;
    return (
      <NavLink key={path} to={path} className={itemClass}>
        <Icon size={15} aria-hidden />
        {label}
      </NavLink>
    );
  });

function IconLink({ page, side }: { page: AppPage; side: 'top' | 'right' }) {
  const { path, label, icon: Icon, shortcut } = page;
  return (
    <Tooltip label={label} shortcut={shortcut} side={side}>
      <NavLink
        to={path}
        aria-label={label}
        className={({ isActive }) =>
          cn(ITEM, 'w-7 justify-center px-0', isActive && 'bg-active text-fg')
        }
      >
        <Icon size={16} aria-hidden />
      </NavLink>
    </Tooltip>
  );
}

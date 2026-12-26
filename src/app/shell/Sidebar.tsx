import {
  ChevronDown,
  ChevronRight,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Sun,
  Workflow,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { selectConceptsByTopic, selectTopics, useEntities } from '@/data';
import { BackupReminder, UpdateNotice } from '@/features/settings';
import { topicMenu } from '@/features/topics';
import { routes } from '@/navigation';
import { UI } from '@/shared/config/ui-config';
import { cn } from '@/shared/lib/cn';
import { setPreferences, useResolvedTheme } from '@/shared/preferences';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { ResizeHandle } from '@/shared/ui/ResizeHandle';
import { Dot } from '@/shared/ui/Tag';
import { Tooltip } from '@/shared/ui/Tooltip';
import { MAIN_PAGES, OTHER_PAGES, type AppPage } from './pages';
import { SaveIndicator } from './SaveIndicator';
import { toggleSidebar, useDialogs, useShell } from './shell-store';

const ITEM =
  'flex h-7 shrink-0 items-center gap-2 rounded-md px-2 text-fg-muted hover:bg-hover hover:text-fg';
const itemClass = ({ isActive }: { isActive: boolean }) =>
  cn(ITEM, isActive && 'bg-active font-medium text-fg');

export function Sidebar() {
  const { sidebarCollapsed, sidebarWidth, topicsExpanded, boardsExpanded } = useShell();
  const navigate = useNavigate();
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
        <IconButton
          icon={Search}
          label="Search"
          shortcut={SHORTCUTS.search.keys}
          onClick={openSearch}
        />
        {MAIN_PAGES.map((page) => (
          <IconLink key={page.path} page={page} side="right" />
        ))}
        <div className="mt-auto flex flex-col items-center gap-1">
          <UpdateNotice iconOnly />
          <BackupReminder iconOnly />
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
      <div className="flex h-11 shrink-0 items-center pr-1.5 pl-3.5">
        <span className="flex-1 font-semibold tracking-tight">HaoStudy</span>
        <IconButton
          icon={PanelLeft}
          label="Collapse sidebar"
          shortcut={SHORTCUTS.toggleSidebar.keys}
          onClick={toggleSidebar}
        />
      </div>
      <div className="flex flex-col gap-px px-2 pb-2">
        <button
          type="button"
          onClick={openSearch}
          className="mb-1.5 flex h-7.5 items-center gap-2 rounded-md border border-line px-2 text-left text-fg-faint hover:bg-hover"
        >
          <Search size={14} aria-hidden />
          <span className="flex-1">Search</span>
          <span className="text-xs">{formatShortcut(SHORTCUTS.search.keys)}</span>
        </button>
        {MAIN_PAGES.map(({ path, label, icon: Icon }) => (
          <NavLink key={path} to={path} className={itemClass}>
            <Icon size={15} aria-hidden />
            {label}
          </NavLink>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <Section
          label="Topics"
          addLabel="Add or edit topics"
          onAdd={() => void navigate(routes.settings('topics'))}
          expanded={topicsExpanded}
          onToggle={() => useShell.setState({ topicsExpanded: !topicsExpanded })}
        >
          <TopicLinks />
        </Section>
        <Section
          label="Boards"
          addLabel="Add or edit boards"
          onAdd={() => void navigate(routes.boards)}
          expanded={boardsExpanded}
          onToggle={() => useShell.setState({ boardsExpanded: !boardsExpanded })}
        >
          <BoardLinks />
        </Section>
      </div>
      <UpdateNotice />
      <BackupReminder />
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

function Section({
  label,
  addLabel,
  onAdd,
  expanded,
  onToggle,
  children,
}: {
  label: string;
  addLabel: string;
  onAdd: () => void;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <section className="mt-2">
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggle}
          className="flex h-6 min-w-0 flex-1 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-fg-faint hover:text-fg"
        >
          <Chevron size={12} aria-hidden />
          {label}
        </button>
        <IconButton icon={Plus} size="sm" label={addLabel} onClick={onAdd} />
      </div>
      {expanded && children}
    </section>
  );
}

function TopicLinks() {
  const topics = useEntities(selectTopics);
  const conceptsByTopic = useEntities(selectConceptsByTopic);
  return topics.map((topic) => (
    <NavLink
      key={topic.id}
      // Without a tab, so that it is marked on every one of them.
      to={`/topics/${topic.id}`}
      onContextMenu={(event) => {
        event.preventDefault();
        const anchor = { x: event.clientX, y: event.clientY };
        openMenu(anchor, topicMenu(topic, anchor));
      }}
      className={itemClass}
    >
      <Dot tone={topic.color} className="mx-1" />
      <span className="flex-1 truncate">{topic.name}</span>
      <span className="text-xs font-normal text-fg-faint">
        {conceptsByTopic.get(topic.id)?.length ?? 0}
      </span>
    </NavLink>
  ));
}

function BoardLinks() {
  const boards = useEntities((state) => state.boards);
  return [...boards.values()]
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map((board) => (
      <NavLink key={board.id} to={routes.board(board.id)} className={itemClass}>
        <Workflow size={14} aria-hidden className="mx-px text-fg-faint" />
        <span className="truncate">{board.name}</span>
      </NavLink>
    ));
}

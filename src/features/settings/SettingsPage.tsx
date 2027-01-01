import {
  Bot,
  CircleArrowUp,
  Database,
  Keyboard,
  LayoutTemplate,
  Palette,
  Search,
  SlidersHorizontal,
  Spline,
  Tags,
  UserRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { NavLink, useParams } from 'react-router';
import { useComputer } from '@/data';
import { AccountSettings, AiSettings } from '@/features/account';
import { SearchTemplateSettings } from '@/features/search';
import { TemplateSettings } from '@/features/templates';
import { routes, type SettingsSection } from '@/navigation';
import { BUILD } from '@/shared/config/build-info';
import { IS_NEW, IS_WIKI } from '@/shared/config/space';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { cn } from '@/shared/lib/cn';
import { formatDateTime } from '@/shared/lib/format';
import { AppearanceSettings } from './AppearanceSettings';
import { ConnectionSettings } from './ConnectionSettings';
import { DataSettings } from './DataSettings';
import { DeveloperSettings } from './DeveloperSettings';
import { FieldSettings } from './FieldSettings';
import { ShortcutList } from './ShortcutList';
import { TopicSettings } from './TopicSettings';
import { TopicTreeSettings } from './TopicTreeSettings';
import { UpdateSettings } from './UpdateSettings';

interface Section {
  label: string;
  icon: LucideIcon;
  Content: ComponentType;
}

const SECTIONS: Record<SettingsSection, Section> = {
  appearance: { label: 'Appearance', icon: Palette, Content: AppearanceSettings },
  topics: {
    label: IS_WIKI ? 'Tags' : 'Topics',
    icon: Tags,
    Content: IS_NEW ? TopicTreeSettings : TopicSettings,
  },
  fields: { label: 'Fields', icon: SlidersHorizontal, Content: FieldSettings },
  templates: { label: 'Templates', icon: LayoutTemplate, Content: TemplateSettings },
  search: { label: 'Search', icon: Search, Content: SearchTemplateSettings },
  relationships: { label: IS_NEW ? 'Lines' : 'Connections', icon: Spline, Content: ConnectionSettings },
  data: { label: 'Data and backup', icon: Database, Content: DataSettings },
  updates: { label: 'Updates', icon: CircleArrowUp, Content: UpdateSettings },
  account: { label: 'Account', icon: UserRound, Content: AccountSettings },
  ai: { label: 'AI access', icon: Bot, Content: AiSettings },
  shortcuts: { label: 'Shortcuts', icon: Keyboard, Content: ShortcutList },
  developer: { label: 'Developer', icon: Wrench, Content: DeveloperSettings },
};
/** A template is a type of concept in Tech and Life, which have no saved filters of the search. Only they have fields, and the Wiki has no connections. */
const MISSING: readonly SettingsSection[] = IS_NEW
  ? ['templates', 'search']
  : ['fields', ...(IS_WIKI ? ['relationships' as const] : [])];
const LIST = (Object.entries(SECTIONS) as [SettingsSection, Section][]).filter(
  ([id]) => !MISSING.includes(id),
);

export function SettingsPage() {
  const { section } = useParams();
  // Only where a program around the app can change its version.
  const canUpdate = useComputer(({ status }) => Boolean(status?.version));
  const list = LIST.filter(([id]) => id !== 'updates' || canUpdate || id === section);
  const [currentId, current] = list.find(([id]) => id === section) ?? list[0]!;
  useDocumentTitle(`Settings: ${current.label}`);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-240 items-start gap-10 px-6 pt-10 pb-20">
        <nav aria-label="Settings" className="sticky top-10 flex w-44 shrink-0 flex-col gap-px">
          <h1 className="mb-2 px-2 text-lg font-semibold">Settings</h1>
          {list.map(([id, { label, icon: Icon }]) => (
            <NavLink
              key={id}
              to={routes.settings(id)}
              className={cn(
                'flex h-7 items-center gap-2 rounded-md px-2 text-fg-muted hover:bg-hover hover:text-fg',
                id === currentId && 'bg-active font-medium text-fg',
              )}
            >
              <Icon size={14} aria-hidden />
              {label}
            </NavLink>
          ))}
          <p className="mt-4 px-2 text-xs text-fg-faint">
            Version {BUILD.commit}
            <br />
            Built {formatDateTime(BUILD.builtAt)}
          </p>
        </nav>
        <div className="min-w-0 flex-1 pt-1">
          <current.Content />
        </div>
      </div>
    </div>
  );
}

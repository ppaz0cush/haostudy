import {
  BookOpen,
  Bot,
  Database,
  Keyboard,
  Palette,
  SlidersHorizontal,
  Spline,
  Tags,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { Fragment, type ComponentType } from 'react';
import { NavLink, useParams } from 'react-router';
import { AccountSettings, AiSettings } from '@/features/account';
import { routes, type SettingsSection } from '@/navigation';
import { BUILD } from '@/shared/config/build-info';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { cn } from '@/shared/lib/cn';
import { formatDateTime } from '@/shared/lib/format';
import { AppearanceSettings } from './AppearanceSettings';
import { ConnectionSettings } from './ConnectionSettings';
import { DataSettings } from './DataSettings';
import { FieldSettings } from './FieldSettings';
import { ChapterList, HowItWorks } from './how-it-works';
import { ShortcutList } from './ShortcutList';
import { TopicTreeSettings } from './TopicTreeSettings';

interface Section {
  label: string;
  icon: LucideIcon;
  Content: ComponentType;
  /** Its chapters, below its name while it is open. */
  Chapters?: ComponentType;
}

/** In the order in which they are listed. */
const SECTIONS: Record<SettingsSection, Section> = {
  'how-it-works': {
    label: 'How it works',
    icon: BookOpen,
    Content: HowItWorks,
    Chapters: ChapterList,
  },
  appearance: { label: 'Appearance', icon: Palette, Content: AppearanceSettings },
  topics: { label: 'Topics', icon: Tags, Content: TopicTreeSettings },
  fields: { label: 'Fields', icon: SlidersHorizontal, Content: FieldSettings },
  relationships: { label: 'Lines', icon: Spline, Content: ConnectionSettings },
  data: { label: 'Data and backup', icon: Database, Content: DataSettings },
  ai: { label: 'AI access', icon: Bot, Content: AiSettings },
  account: { label: 'Account', icon: UserRound, Content: AccountSettings },
  shortcuts: { label: 'Shortcuts', icon: Keyboard, Content: ShortcutList },
};
const LIST = Object.entries(SECTIONS) as [SettingsSection, Section][];

export function SettingsPage() {
  const { section } = useParams();
  const [currentId, current] = LIST.find(([id]) => id === section) ?? LIST[0]!;
  useDocumentTitle(`Settings: ${current.label}`);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-240 items-start gap-10 px-6 pt-10 pb-20">
        <nav
          aria-label="Settings"
          className="sticky top-10 -m-1 flex max-h-[calc(100dvh-5rem)] w-46 shrink-0 flex-col gap-px overflow-y-auto p-1"
        >
          <h1 className="mb-2 px-2 text-lg font-semibold">Settings</h1>
          {LIST.map(([id, { label, icon: Icon, Chapters }]) => (
            <Fragment key={id}>
              <NavLink
                to={routes.settings(id)}
                className={cn(
                  'flex h-7 shrink-0 items-center gap-2 rounded-md px-2 text-fg-muted hover:bg-hover hover:text-fg',
                  id === currentId && 'bg-active font-medium text-fg',
                )}
              >
                <Icon size={14} aria-hidden />
                {label}
              </NavLink>
              {id === currentId && Chapters && <Chapters />}
            </Fragment>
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

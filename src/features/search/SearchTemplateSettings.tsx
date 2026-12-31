import { Ellipsis } from 'lucide-react';
import { useEntities, useSearchDefault, useSearchTemplates } from '@/data';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import { openMenu } from '@/shared/ui/overlays';
import { SettingGroup } from '@/shared/ui/SettingRow';
import { filterInWords } from './filter-words';
import { searchTemplateMenu } from './template-actions';

const KEYS = formatShortcut(SHORTCUTS.search.keys);

/** The section in the settings: the same templates as in the search. */
export function SearchTemplateSettings() {
  const templates = useSearchTemplates();
  const preset = useSearchDefault();
  const entities = useEntities();
  return (
    <SettingGroup
      title="Search templates"
      description={`Filters of the search (${KEYS}) that you have saved under a name. Choose filters there, and then “Save as template…”. The search begins with one of them if you want that, and otherwise with everything. Draft has templates of its own.`}
    >
      <ul>
        {templates.map((template) => (
          <li key={template.id} className="flex min-h-9 items-center gap-4 border-b border-line">
            <span title={template.name} className="w-44 shrink-0 truncate px-1 font-medium">
              {template.name}
            </span>
            <span className="min-w-0 flex-1 truncate text-fg-faint">
              {filterInWords(template.filters, entities)}
            </span>
            {template.id === preset?.id && (
              <span className="shrink-0 text-xs text-fg-muted">{KEYS} begins with this</span>
            )}
            <IconButton
              icon={Ellipsis}
              size="sm"
              label={`Actions for ${template.name}`}
              onClick={(event) =>
                openMenu(
                  event.currentTarget,
                  searchTemplateMenu(template, { anchor: event.currentTarget, templates, preset }),
                )
              }
            />
          </li>
        ))}
      </ul>
      {templates.length === 0 && <p className="py-2 text-fg-faint">No templates yet</p>}
    </SettingGroup>
  );
}

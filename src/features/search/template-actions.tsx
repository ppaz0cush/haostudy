import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  beginSearchWith,
  deleteSearchTemplate,
  moveSearchTemplate,
  saveSearchTemplate,
  useSearchTemplates,
  type SearchTemplate,
} from '@/data';
import { createId, isSameSearch, isSearchFiltered, type Id, type SearchFilter } from '@/domain';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { OptionEditor } from '@/shared/ui/OptionEditor';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

function save(template: Pick<SearchTemplate, 'id' | 'name' | 'filters'>): void {
  if (saveSearchTemplate(template)) return;
  toast({
    title: `“${template.name}” was not saved`,
    description: 'A template cannot have that much in it. Choose fewer boards, topics or pages.',
  });
}

/** Asks for the name of a template that already exists. */
function Rename({ id, onDone }: { id: Id; onDone: () => void }) {
  const template = useSearchTemplates().find((one) => one.id === id);
  return (
    template && (
      <OptionEditor
        label="Template name"
        name={template.name}
        onRename={(name) => save({ ...template, name })}
        onDone={onDone}
      />
    )
  );
}

export const askForSearchTemplate = (anchor: PopupAnchor, filters: SearchFilter): void =>
  openPopover(anchor, (close) => (
    <OptionEditor
      label="Template name"
      name=""
      onRename={(name) => save({ id: createId('sea'), name, filters })}
      onDone={close}
    />
  ));

function remove({ id, name }: SearchTemplate): void {
  const bringBack = deleteSearchTemplate(id);
  toast({
    title: `Deleted search template “${name}”`,
    action: { label: 'Undo', onClick: bringBack },
  });
}

interface MenuOptions {
  anchor: Element;
  templates: readonly SearchTemplate[];
  /** What Ctrl+K begins with. */
  preset: SearchTemplate | null;
  /** The filters of the search that is open. Without them, the templates are below each other. */
  present?: SearchFilter;
}

/** What can be done with a template wherever it is shown. */
export function searchTemplateMenu(
  template: SearchTemplate,
  { anchor, templates, preset, present }: MenuOptions,
): MenuEntry[] {
  const { id, filters } = template;
  const isPreset = preset?.id === id;
  return [
    {
      label: 'Rename',
      icon: Pencil,
      onSelect: () => openPopover(anchor, (close) => <Rename key={id} id={id} onDone={close} />),
    },
    ...(present
      ? [
          {
            label: 'Replace with the present filters',
            icon: RefreshCw,
            disabled: !isSearchFiltered(present) || isSameSearch(present, filters),
            onSelect: () => save({ ...template, filters: present }),
          },
        ]
      : []),
    {
      label: 'Begin with this',
      icon: Search,
      checked: isPreset,
      onSelect: () => beginSearchWith(isPreset ? null : id),
    },
    { type: 'separator' },
    {
      label: present ? 'Move left' : 'Move up',
      icon: present ? ArrowLeft : ArrowUp,
      disabled: templates[0]?.id === id,
      onSelect: () => moveSearchTemplate(id, -1),
    },
    {
      label: present ? 'Move right' : 'Move down',
      icon: present ? ArrowRight : ArrowDown,
      disabled: templates.at(-1)?.id === id,
      onSelect: () => moveSearchTemplate(id, 1),
    },
    { type: 'separator' },
    {
      label: 'Delete template',
      icon: Trash2,
      danger: true,
      onSelect: () => remove(template),
    },
  ];
}

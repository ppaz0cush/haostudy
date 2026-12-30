import { History, LayoutTemplate, Trash2 } from 'lucide-react';
import { transact, undoHandle } from '@/data';
import {
  createTemplate,
  deleteTemplate,
  updateTemplate,
  type DocBlock,
  type Id,
  type Template,
} from '@/domain';
import { openHistory } from '@/features/history';
import { IS_WIKI } from '@/shared/config/space';
import { textIn } from '@/shared/lib/form-text';
import { LineInput } from '@/shared/ui/Input';
import type { MenuEntry, MenuItem, PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { SaveAsTemplate } from './SaveAsTemplate';

/** Changes to templates made from the interface, with their wording and undo. */
export const templateActions = {
  /** Asks for the name first, like everything new. */
  add(anchor: PopupAnchor, open: (id: Id) => void): void {
    openPopover(anchor, (close) => (
      <form
        className="p-2"
        onSubmit={(event) => {
          event.preventDefault();
          const name = textIn(event.currentTarget, 'name');
          if (!name) return;
          close();
          open(transact({ label: 'Add template' }, (tx) => createTemplate(tx, { name })).id);
        }}
      >
        <LineInput
          name="name"
          aria-label="Name of the template"
          placeholder="Name of the template"
          autoFocus
          className="w-60"
        />
      </form>
    ));
  },

  rename(id: Id, name: string): void {
    transact({ label: 'Rename template' }, (tx) => updateTemplate(tx, id, { name }));
  },

  remove({ id, name }: Template): void {
    transact({ label: `Delete template “${name}”` }, (tx) => deleteTemplate(tx, id));
    toast({
      title: `Deleted template “${name}”`,
      description: IS_WIKI
        ? undefined
        : 'It is in the trash. Texts that were started with it stay as they are.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },
};

/** What can be done with a template wherever it is shown. */
export const templateMenu = (template: Template): MenuEntry[] => [
  ...(IS_WIKI
    ? []
    : ([
        {
          label: 'Version history…',
          icon: History,
          onSelect: () => openHistory({ collection: 'templates', id: template.id }),
        },
        { type: 'separator' },
      ] satisfies MenuEntry[])),
  {
    label: 'Delete template',
    icon: Trash2,
    danger: true,
    onSelect: () => templateActions.remove(template),
  },
];

/** For the menu of whatever has a text. */
export const saveAsTemplate = (
  source: Id | readonly DocBlock[] | null,
  anchor: PopupAnchor,
  navigate: (path: string) => void,
): MenuItem => ({
  label: 'Save as template…',
  icon: LayoutTemplate,
  disabled: source === null,
  hint: source === null ? 'No text yet' : undefined,
  onSelect: () => {
    if (!source) return;
    openPopover(anchor, (close) => (
      <SaveAsTemplate source={source} navigate={navigate} onDone={close} />
    ));
  },
});

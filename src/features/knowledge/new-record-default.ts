import { ListPlus } from 'lucide-react';
import { setNewRecordDefaults, useNewRecordDefaults, type NewRecordDefaults } from '@/data';
import type { SubpageScope } from '@/domain';
import { choiceEntries, type Choices } from '@/shared/ui/choices';
import type { MenuEntry } from '@/shared/ui/menu-types';

/** In the menu of a column header: what new records begin with. */
export const choiceDefaultEntry =
  <S extends SubpageScope, K extends keyof NewRecordDefaults[S]>(
    scope: S,
    field: K,
    choices: Choices<NewRecordDefaults[S][K]>,
  ) =>
  (): MenuEntry => ({
    type: 'submenu',
    label: `Default for new ${scope}`,
    icon: ListPlus,
    items: choiceEntries(choices, useNewRecordDefaults.getState()[scope][field], (value) =>
      setNewRecordDefaults(scope, { [field]: value } as unknown as Partial<NewRecordDefaults[S]>),
    ),
  });

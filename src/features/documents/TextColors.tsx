import { COLORS_DEFAULT } from '@blocknote/core';
import { ComponentsContext, useComponentsContext } from '@blocknote/react';
import { useMemo, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { COLORS } from '@/domain';
import { PICTURE_COLORS } from '@/features/drawings';
import { textColorEntries } from '@/shared/ui/color-menu';
import { MenuEntries } from '@/shared/ui/MenuEntries';
import type { MenuEntry } from '@/shared/ui/menu-types';

// What another program gets when words are copied.
for (const name of COLORS) {
  const { text, background } = PICTURE_COLORS.tone(name);
  COLORS_DEFAULT[name] = { text, background };
}

type Components = NonNullable<ReturnType<typeof useComponentsContext>>;
type DropdownProps = ComponentProps<Components['Generic']['Menu']['Dropdown']>;

interface Choice {
  color: string;
  setColor: (color: string) => void;
}
/** What BlockNote gives to its own picker. */
interface PickerProps {
  text?: Choice;
  background?: Choice;
}

/** BlockNote's list cannot be changed, but all of its menus put the same picker into a dropdown with this class. So it is replaced there. */
function withOurPicker(components: Components): Components {
  const { Generic } = components;
  const Dropdown = (props: DropdownProps) => (
    <Generic.Menu.Dropdown {...props}>
      {props.className?.includes('bn-color-picker-dropdown') ? (
        <TextColors {...(props.children as ReactElement<PickerProps>).props} />
      ) : (
        props.children
      )}
    </Generic.Menu.Dropdown>
  );
  return { ...components, Generic: { ...Generic, Menu: { ...Generic.Menu, Dropdown } } };
}

/** Whatever offers a color in the editor offers those of the app: for chosen words, a block, a cell, a row and a column. `tests/e2e/documents.spec.ts` opens the menus. */
export function WithTextColors({ children }: { children: ReactNode }) {
  const components = useComponentsContext()!;
  const value = useMemo(() => withOurPicker(components), [components]);
  return <ComponentsContext value={value}>{children}</ComponentsContext>;
}

function TextColors({ text, background }: PickerProps) {
  // The menu of a block does not hear of what was chosen in it.
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const groupOf = (label: string, choice: Choice | undefined): MenuEntry[] => {
    if (!choice) return [];
    const choose = (color: string) => {
      choice.setColor(color);
      setChosen((others) => ({ ...others, [label]: color }));
    };
    return [{ type: 'label', label }, ...textColorEntries(chosen[label] ?? choice.color, choose)];
  };
  return (
    // In BlockNote's menus, “accent” is the background of an entry.
    <div className="[--accent:var(--link)]">
      <MenuEntries entries={[...groupOf('Text', text), ...groupOf('Background', background)]} />
    </div>
  );
}

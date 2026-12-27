import { selectSubpages, transact, useEntities } from '@/data';
import { createSubpage, type Id, type SubpageScope } from '@/domain';
import { useLive, type Live } from '@/shared/lib/live';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { openPopover } from '@/shared/ui/overlays';

interface SubpagePickerProps {
  scope: SubpageScope;
  value: Live<readonly Id[]>;
  onChange: (value: Id[]) => void;
}

/** Chooses pages, and creates them on the first level. */
export function openSubpagePicker(
  scope: SubpageScope,
  anchor: PopupAnchor,
  value: Live<readonly Id[]>,
  onChange: (value: Id[]) => void,
): void {
  openPopover(anchor, () => <SubpagePicker scope={scope} value={value} onChange={onChange} />);
}

function SubpagePicker({ scope, value, onChange }: SubpagePickerProps) {
  const chosen = useLive(value);
  const all = useEntities((state) => state.subpages);
  const subpages = useEntities(selectSubpages);
  return (
    <OptionPicker
      label="Pages"
      placeholder="Find or create a page…"
      options={subpages
        .filter((subpage) => subpage.scope === scope)
        .map(({ id, name, parentId }) => {
          const parent = parentId && all.get(parentId);
          return { value: id, label: name, ...(parent && { hint: `in ${parent.name}` }) };
        })}
      value={chosen}
      onChange={onChange}
      onCreate={(name) => {
        const subpage = transact({ label: `Create page “${name}”` }, (tx) =>
          createSubpage(tx, { name, scope, parentId: null }),
        );
        if (subpage) onChange([...chosen, subpage.id]);
      }}
    />
  );
}

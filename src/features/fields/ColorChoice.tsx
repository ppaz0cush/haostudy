import { COLORS, type ColorName } from '@/domain';
import { capitalize } from '@/shared/lib/format';
import { RadioGroup } from '@/shared/ui/RadioGroup';
import { Dot } from '@/shared/ui/Tag';

/** The palette in one row, for an editor in a popover. */
export const ColorChoice = ({
  value,
  onChange,
}: {
  value: ColorName;
  onChange: (color: ColorName) => void;
}) => (
  <RadioGroup
    label="Color"
    value={value}
    onValueChange={onChange}
    options={COLORS.map((color) => ({
      value: color,
      label: <Dot tone={color} className="size-3.5" />,
      name: capitalize(color),
      title: capitalize(color),
    }))}
    className="flex justify-between px-2 pb-1.5"
    optionClassName="flex size-6 items-center justify-center rounded-md hover:bg-hover data-checked:bg-active"
  />
);

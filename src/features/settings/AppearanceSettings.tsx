import { NODE_SHAPES, type NodeShape, type Preferences } from '@/domain';
import { IS_NEW, IS_WIKI } from '@/shared/config/space';
import { capitalize, plural } from '@/shared/lib/format';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { Segmented, Stepper, Switch } from '@/shared/ui/controls';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';

/** Keys whose value is one of a few words. */
type ChoiceKey = {
  [K in keyof Preferences]: Preferences[K] extends string ? K : never;
}[keyof Preferences];
type SwitchKey = {
  [K in keyof Preferences]: Preferences[K] extends boolean ? K : never;
}[keyof Preferences];

function ChoiceRow<K extends ChoiceKey>({
  name,
  label,
  description,
  options,
}: {
  name: K;
  label: string;
  description?: string;
  options: readonly { value: Preferences[K]; label: string }[];
}) {
  const value = usePreferences((state) => state[name]);
  return (
    <SettingRow label={label} description={description}>
      <Segmented
        label={label}
        value={value}
        options={options}
        onValueChange={(next) => setPreferences({ [name]: next })}
      />
    </SettingRow>
  );
}

function SwitchRow({ name, label }: { name: SwitchKey; label: string }) {
  const checked = usePreferences((state) => state[name]);
  return (
    <SettingRow label={label}>
      <Switch
        label={label}
        checked={checked}
        onCheckedChange={(next) => setPreferences({ [name]: next })}
      />
    </SettingRow>
  );
}

const SIZES = [
  { value: 'small', label: 'Small' },
  { value: 'default', label: 'Default' },
  { value: 'large', label: 'Large' },
] as const;

export function AppearanceSettings() {
  const { newNodeShape, explorationDepth } = usePreferences();
  return (
    <>
      <SettingGroup
        title="Interface"
        description="Everything on this page is the same on all your computers."
      >
        <ChoiceRow
          name="theme"
          label="Theme"
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ]}
        />
        <ChoiceRow name="interfaceScale" label="Interface size" options={SIZES} />
        <ChoiceRow
          name="density"
          label="Table rows"
          options={[
            { value: 'compact', label: 'Compact' },
            { value: 'comfortable', label: 'Comfortable' },
          ]}
        />
      </SettingGroup>
      <SettingGroup title="Documents">
        <ChoiceRow name="documentTextSize" label="Text size" options={SIZES} />
        <ChoiceRow
          name="documentWidth"
          label="Width"
          description="On full pages. The side panel follows its own width."
          options={[
            { value: 'normal', label: 'Normal' },
            { value: 'wide', label: 'Wide' },
          ]}
        />
      </SettingGroup>
      {!IS_WIKI && (
        <SettingGroup title={IS_NEW ? 'Drawings and exploration' : 'Boards and exploration'}>
          <ChoiceRow
            name="boardLabels"
            label={IS_NEW ? 'Words of lines' : 'Connection labels'}
            description={
              IS_NEW
                ? '“When needed” shows your own words, and the kinds on hover or selection.'
                : '“When needed” shows custom labels, and the others on hover or selection.'
            }
            options={[
              { value: 'auto', label: 'When needed' },
              { value: 'always', label: 'Always' },
            ]}
          />
          <SettingRow label="Shape of new concepts">
            <select
              aria-label="Shape of new concepts"
              value={newNodeShape}
              onChange={(event) =>
                setPreferences({ newNodeShape: event.target.value as NodeShape })
              }
              className="h-7 rounded-md border border-line-strong bg-raised px-1.5"
            >
              {NODE_SHAPES.map((shape) => (
                <option key={shape} value={shape}>
                  {capitalize(shape)}
                </option>
              ))}
            </select>
          </SettingRow>
          <SwitchRow name="boardGrid" label="Show grid" />
          <SwitchRow name="boardSnap" label="Snap to grid" />
          <SwitchRow name="boardMinimap" label="Show overview map" />
          <SettingRow
            label="Exploration starts with"
            description="How far from a concept its surroundings are shown at first."
          >
            <Stepper
              label="Steps"
              value={explorationDepth}
              min={1}
              max={3}
              format={(steps) => plural(steps, 'step')}
              onValueChange={(next) =>
                setPreferences({ explorationDepth: next as Preferences['explorationDepth'] })
              }
            />
          </SettingRow>
        </SettingGroup>
      )}
    </>
  );
}

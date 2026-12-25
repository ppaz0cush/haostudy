import { persistence, useSaveStatus, useSimulation } from '@/data';
import { Button } from '@/shared/ui/Button';
import { Slider, Switch } from '@/shared/ui/controls';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';

/** Makes the server look slow or out of reach. */
export function DeveloperSettings() {
  const { latency, failWrites, failReads } = useSimulation();
  const { phase, unsaved } = useSaveStatus();
  return (
    <SettingGroup
      title="Simulated problems with the server"
      description="For trying out what happens when the server is slow or cannot be reached. The switches apply only in this browser, and stay on after a reload until you turn them off."
    >
      <SettingRow label="Delay" description="Added whenever something is loaded or saved.">
        <Slider
          label="Delay"
          value={latency}
          min={0}
          max={3000}
          step={100}
          onValueChange={(value) => useSimulation.setState({ latency: value })}
        />
        <span className="w-16 text-right text-fg-muted tabular-nums">{latency} ms</span>
      </SettingRow>
      <SettingRow
        label="Saving fails"
        description="Changes stay in the app, are kept across reloads and saved once this is off."
      >
        <Switch
          label="Saving fails"
          checked={failWrites}
          onCheckedChange={(checked) => {
            useSimulation.setState({ failWrites: checked });
            if (!checked) void persistence.flush();
          }}
        />
      </SettingRow>
      <SettingRow
        label="Loading fails"
        description="Documents and images show an error with a way to try again."
      >
        <Switch
          label="Loading fails"
          checked={failReads}
          onCheckedChange={(checked) => useSimulation.setState({ failReads: checked })}
        />
      </SettingRow>
      <SettingRow label="Unsaved changes" description={`State of the save queue: ${phase}.`}>
        <span className="text-fg-muted tabular-nums">{unsaved}</span>
        <Button size="sm" disabled={unsaved === 0} onClick={() => void persistence.flush()}>
          Save now
        </Button>
      </SettingRow>
    </SettingGroup>
  );
}

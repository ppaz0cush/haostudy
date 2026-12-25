import { Copy, RefreshCw } from 'lucide-react';
import {
  MCP_PATH,
  renewAiKey,
  setAiAccess,
  TOOLS,
  useAiAccess,
  useAiConnection,
  useLastAiCall,
} from '@/features/ai-access';
import { formatDateTime } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Switch } from '@/shared/ui/controls';
import { confirm } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';

const STATUS = {
  connecting: 'Connecting…',
  ready: 'Ready',
  'not-available': 'Not available',
};

const isTool = (name: string): name is keyof typeof TOOLS => name in TOOLS;

export function AiAccessSettings() {
  const { enabled, token } = useAiAccess();
  const status = useAiConnection((state) => state.status);
  const last = useLastAiCall();
  const url = window.location.origin + MCP_PATH;

  const copy = async (text: string, what: string) => {
    await navigator.clipboard.writeText(text);
    toast({ title: `Copied the ${what}`, description: 'It contains the access key.' });
  };
  const configuration = JSON.stringify(
    {
      mcpServers: {
        haostudy: {
          type: 'http',
          url,
          headers: { Authorization: `Bearer ${token}` },
          tools: ['*'],
        },
      },
    },
    null,
    2,
  );
  const header = `--header "Authorization: Bearer ${token}"`;
  const commands = [
    ['GitHub Copilot CLI', `copilot mcp add --transport http ${header} haostudy ${url}`],
    ['Claude Code', `claude mcp add --transport http haostudy ${url} ${header}`],
  ] as const;

  return (
    <>
      <SettingGroup
        title="AI access"
        description="Lets an AI assistant on this computer read your knowledge and open pages here, through the Model Context Protocol (MCP). HaoStudy has to run on this computer for that. For programs elsewhere, create a key under Account."
      >
        <SettingRow
          label="Allow AI access"
          description="It can read everything: concepts, documents, answers, files, settings and what is on the screen. It cannot change anything. What it reads is sent to the company behind the assistant."
        >
          <Switch label="Allow AI access" checked={enabled} onCheckedChange={setAiAccess} />
        </SettingRow>
        {enabled && (
          <>
            <SettingRow
              label="Status"
              description={
                status === 'not-available'
                  ? 'HaoStudy on this computer does not answer. Start HaoStudy again there. If that does not help, the terminal says what is missing.'
                  : last.at
                    ? `Last used ${formatDateTime(last.at)}: ${isTool(last.tool) ? TOOLS[last.tool].title.toLowerCase() : last.tool}`
                    : 'Not used yet.'
              }
            >
              <span role="status" className={status === 'ready' ? 'text-fg' : 'text-fg-muted'}>
                {STATUS[status]}
              </span>
            </SettingRow>
            <SettingRow
              label="Access key"
              description="Works only on this computer. A new key locks out every assistant that uses the old one."
            >
              <span data-private className="font-mono text-fg-muted">
                {token.slice(0, 4)}…
              </span>
              <Button
                icon={RefreshCw}
                onClick={() =>
                  void confirm({
                    title: 'Create a new access key?',
                    description: 'Assistants that are set up already need the new configuration.',
                    confirmLabel: 'Create new key',
                  }).then((confirmed) => confirmed && renewAiKey())
                }
              >
                New key
              </Button>
            </SettingRow>
          </>
        )}
      </SettingGroup>
      {enabled && (
        <SettingGroup
          title="Connect an assistant"
          description="Do this once. Afterwards HaoStudy only has to be open in a browser tab."
        >
          {commands.map(([name, command]) => (
            <SettingRow key={name} label={name} description="Run this command once in a terminal.">
              <Button icon={Copy} onClick={() => void copy(command, 'command')}>
                Copy command
              </Button>
            </SettingRow>
          ))}
          <SettingRow
            label="Other assistants"
            description="Add this to the MCP configuration of the assistant."
          >
            <Button icon={Copy} onClick={() => void copy(configuration, 'configuration')}>
              Copy configuration
            </Button>
          </SettingRow>
        </SettingGroup>
      )}
    </>
  );
}

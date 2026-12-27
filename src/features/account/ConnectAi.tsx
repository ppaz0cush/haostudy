import { Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { MCP_PATH } from '@/contract';
import { Button } from '@/shared/ui/Button';
import { SettingGroup } from '@/shared/ui/SettingRow';
import { CopyField } from './CopyField';
import { NewKeyDialog } from './NewKeyDialog';

const DOCUMENTATION = '/api/v1/openapi.json';

/** What an AI needs to be let in. It is the same for all of them, and works without a connection. */
export function ConnectAi({ onNewKey }: { onNewKey: () => void }) {
  const [isCreating, setIsCreating] = useState(false);
  const address = location.origin + MCP_PATH;
  return (
    <SettingGroup
      title="Connect an AI"
      description="Every AI gets the same address. You decide for each one what it may do, and can end it at any time."
    >
      <Way label="Address for AIs">
        <CopyField label="Address for AIs" value={address} />
        {location.hostname === 'localhost' && (
          <p className="mt-1.5 text-fg-muted">
            Only programs on this computer can reach it. An AI website needs the address of your
            HaoStudy on the internet.
          </p>
        )}
      </Way>
      <Way label="AI website or app">
        <p className="text-fg-muted">
          Add a custom connector (MCP) with this address there. It opens a page of HaoStudy, where
          you sign in and choose what it may do.
        </p>
      </Way>
      <Way label="Program in the terminal">
        <p className="mb-2 text-fg-muted">
          It needs the same address, and opens the same page. For example, in Copilot CLI:
        </p>
        <CopyField
          label="Command for Copilot CLI"
          value={`copilot mcp add --transport http haostudy ${address}`}
        />
      </Way>
      <Way label="Program that cannot open a page">
        <p className="mb-2 text-fg-muted">
          Give it a key instead, which it sends as “Authorization: Bearer …”. Scripts find
          everything they can do in the{' '}
          <a
            href={DOCUMENTATION}
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline"
          >
            description for programs
          </a>
          .
        </p>
        <Button icon={Plus} onClick={() => setIsCreating(true)}>
          New key…
        </Button>
      </Way>
      <NewKeyDialog isOpen={isCreating} onClose={() => setIsCreating(false)} onCreated={onNewKey} />
    </SettingGroup>
  );
}

function Way({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-b border-line py-2.5 last:border-0">
      <p className="mb-0.5 font-medium">{label}</p>
      {children}
    </div>
  );
}

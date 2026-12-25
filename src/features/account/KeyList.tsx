import { Plus } from 'lucide-react';
import { useState } from 'react';
import { revokeAccess, type AccessEntry } from '@/data';
import { formatDateTime, formatRelative, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { confirm } from '@/shared/ui/overlays';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';
import { toast } from '@/shared/ui/toast';
import { NewKeyDialog } from './NewKeyDialog';

const DOCUMENTATION = '/api/v1/openapi.json';

const describe = ({ createdAt, lastUsedAt }: AccessEntry): string =>
  `${lastUsedAt === createdAt ? 'Not used yet' : `Last used ${formatRelative(lastUsedAt)}`}. Created on ${formatDateTime(createdAt)}.`;

export function KeyList({
  keys,
  onChanged,
}: {
  keys: readonly AccessEntry[];
  onChanged: () => void;
}) {
  const [isCreating, setIsCreating] = useState(false);
  const takeBack = async ({ id, name }: AccessEntry) => {
    const isConfirmed = await confirm({
      title: `Take back the key “${name}”?`,
      description:
        'The program that uses it has no access any more. This cannot be undone, but you can create a new key.',
      confirmLabel: 'Take back',
      danger: true,
    });
    if (!isConfirmed) return;
    try {
      await revokeAccess(id);
    } catch (error) {
      toast({ title: 'The key could not be taken back', description: reasonOf(error) });
    }
    onChanged();
  };
  return (
    <SettingGroup
      title="Keys for programs"
      description={
        <>
          With a key, an AI agent or a script can read and change everything here without your
          password. What it can do is described for programs at{' '}
          <a
            href={DOCUMENTATION}
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline"
          >
            {DOCUMENTATION}
          </a>
          .
        </>
      }
    >
      {keys.map((key) => (
        <SettingRow key={key.id} label={key.name} description={describe(key)}>
          <Button aria-label={`Take back ${key.name}`} onClick={() => void takeBack(key)}>
            Take back…
          </Button>
        </SettingRow>
      ))}
      <SettingRow
        label="New key"
        description={
          keys.length === 0
            ? 'There are no keys yet. Create one for each program, so that you can take back a single one.'
            : 'Create one for each program, so that you can take back a single one.'
        }
      >
        <Button icon={Plus} onClick={() => setIsCreating(true)}>
          Create a key…
        </Button>
      </SettingRow>
      <NewKeyDialog
        isOpen={isCreating}
        onClose={() => setIsCreating(false)}
        onCreated={onChanged}
      />
    </SettingGroup>
  );
}

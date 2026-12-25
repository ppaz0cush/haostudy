import { revokeAccess, signOut, useSaveStatus, type AccessEntry } from '@/data';
import { formatDateTime, formatRelative, plural, reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { confirm } from '@/shared/ui/overlays';
import { SettingGroup, SettingRow } from '@/shared/ui/SettingRow';
import { toast } from '@/shared/ui/toast';

/** Whoever signs out may not come back to this browser, so everything has to be on the server before. */
async function signOutHere(): Promise<void> {
  try {
    while (!(await signOut())) {
      const { unsaved } = useSaveStatus.getState();
      const isTryingAgain = await confirm({
        title: 'Not everything is saved yet',
        description: `The server does not have ${unsaved === 1 ? 'your last change' : `your last ${plural(unsaved, 'change')}`}. You are still signed in, because you would only find that in this browser otherwise. Nothing is lost.`,
        confirmLabel: 'Try again',
      });
      if (!isTryingAgain) return;
    }
  } catch (error) {
    toast({ title: 'You are still signed in', description: reasonOf(error) });
  }
}

const describe = ({ isCurrent, createdAt, lastUsedAt }: AccessEntry): string =>
  `${isCurrent ? 'This browser' : `Last used ${formatRelative(lastUsedAt)}`}. Signed in on ${formatDateTime(createdAt)}.`;

export function BrowserList({
  browsers,
  onChanged,
}: {
  browsers: readonly AccessEntry[];
  onChanged: () => void;
}) {
  const signOutElsewhere = async ({ id, name }: AccessEntry) => {
    try {
      await revokeAccess(id);
      toast({ title: `Signed out ${name}`, description: 'It needs the password again.' });
    } catch (error) {
      toast({ title: `${name} could not be signed out`, description: reasonOf(error) });
    }
    onChanged();
  };
  const latestFirst = [
    ...browsers.filter(({ isCurrent }) => isCurrent),
    ...browsers.filter(({ isCurrent }) => !isCurrent),
  ];
  return (
    <SettingGroup
      title="Signed-in browsers"
      description="A browser that is not used for a month is signed out. Sign out everything here that you do not recognize, and change the password."
    >
      {latestFirst.map((browser) => (
        <SettingRow key={browser.id} label={browser.name} description={describe(browser)}>
          <Button
            aria-label={browser.isCurrent ? 'Sign out of this browser' : `Sign out ${browser.name}`}
            onClick={() => void (browser.isCurrent ? signOutHere() : signOutElsewhere(browser))}
          >
            Sign out
          </Button>
        </SettingRow>
      ))}
    </SettingGroup>
  );
}

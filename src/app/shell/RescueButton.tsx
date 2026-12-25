import { Download } from 'lucide-react';
import { useState } from 'react';
import { persistence, rescueData } from '@/data';
import { downloadFile } from '@/shared/lib/download';
import { Button } from '@/shared/ui/Button';

/** Downloads everything and returns what to tell the user. */
async function rescue(): Promise<string> {
  try {
    // What is not saved yet is read from the copy that this makes.
    persistence.secure();
    const { file, problem, missingFiles, hasEarlierData } = await rescueData();
    downloadFile(file, 'haostudy-backup', 'zip');
    return [
      problem
        ? `Downloaded. The file contains everything that could be read, but this version could not restore it as it is: ${problem}. Keep it until that is repaired.`
        : 'Downloaded. As soon as HaoStudy works again, you can restore this file in Settings, Data and backup.',
      ...(missingFiles.length > 0
        ? [`These images or files could not be read: ${missingFiles.join(', ')}.`]
        : []),
      ...(hasEarlierData ? ['Earlier data stays in this browser and is not in the file.'] : []),
    ].join(' ');
  } catch (error) {
    return error instanceof Error ? `${error.message}.` : String(error);
  }
}

/** For screens that appear when something is broken. It needs nothing that may be the reason. */
export function RescueButton() {
  const [message, setMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const start = async () => {
    setIsBusy(true);
    setMessage('Reading your data…');
    setMessage(await rescue());
    setIsBusy(false);
  };
  return (
    <>
      <Button icon={Download} disabled={isBusy} onClick={() => void start()}>
        Download my data
      </Button>
      {message && (
        <p role="status" className="basis-full text-fg-muted">
          {message}
        </p>
      )}
    </>
  );
}

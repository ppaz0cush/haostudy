import { Dialog } from './Dialog';
import { ProgressBar, type Progress } from './ProgressBar';

/** While everything is replaced. It cannot be closed, because what would be done behind it would get lost. */
export function ProgressDialog({ label, value }: Progress) {
  return (
    <Dialog
      open
      title="One moment"
      description={
        value === null
          ? 'Keep this page open.'
          : 'Everything is checked after copying. Keep this page open.'
      }
    >
      <div className="px-4 pt-2 pb-5">
        <ProgressBar label={label} value={value} />
      </div>
    </Dialog>
  );
}

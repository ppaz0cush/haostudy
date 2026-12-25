import { reasonOf } from '@/shared/lib/format';
import { showProgress, tell } from '@/shared/ui/overlays';

interface Replacement {
  /** What the user reads meanwhile. */
  label: string;
  /** What the user reads when it does not work. */
  failure: string;
  /** Whether it can say how far it is. */
  isMeasured?: boolean;
  run: (onProgress: (done: number) => void) => Promise<void>;
}

/**
 * Exchanges all data, while nothing else can be done. After a success, the dialog stays until the page has loaded
 * again, because what is visible behind it belongs to the data that was put aside.
 */
export async function replaceData({
  label,
  failure,
  isMeasured = true,
  run,
}: Replacement): Promise<void> {
  showProgress({ label, value: isMeasured ? 0 : null });
  try {
    await run((value) => showProgress({ label, value }));
  } catch (error) {
    showProgress(null);
    await tell(failure, `${reasonOf(error).replace(/\.$/, '')}. The current data is unchanged.`);
  }
}

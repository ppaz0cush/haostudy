import { reasonOf } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';

/**
 * For what no code has expected, such as a mistake in an action. Without it the user would click, nothing would happen,
 * and nobody would hear of it. Whoever can say more catches the error first.
 */
export function reportFailures(): void {
  const report = (error: unknown) =>
    toast({
      id: 'failure',
      title: 'That did not work',
      description: `${reasonOf(error)} If it happens again, reload the page.`,
    });
  window.addEventListener('unhandledrejection', ({ reason }) => report(reason));
  // Without an error, it is a remark of the browser, for example about a layout that took too long.
  window.addEventListener('error', ({ error }) => error && report(error));
}

/**
 * For errors after which React has drawn the page again, with success. The user has not noticed anything, so only the
 * console hears of them.
 */
export function noteRecovery(error: unknown): void {
  console.error('React has recovered from', (error instanceof Error && error.cause) || error);
}

import { z } from 'zod';

/**
 * On the user's computer, the program that serves the app also looks after the data (`tools/computer`). It answers here, next
 * to the API. A published app has nothing like that, and answers with its page.
 */
export const COMPUTER_PATH = '/computer';
export const BACKUP_PATH = `${COMPUTER_PATH}/backup`;
export const SECOND_FOLDER_PATH = `${COMPUTER_PATH}/second-folder`;

export const computerStatus = z.object({
  backup: z.object({
    /** The last good one, and when the data in it was read. */
    last: z.object({ at: z.iso.datetime(), folder: z.string() }).nullable(),
    /** Why the last attempt has failed. Null as soon as one has worked. */
    problem: z.string().nullable(),
    /** Where the user wants another copy of each. */
    second: z
      .object({
        folder: z.string(),
        at: z.iso.datetime().nullable(),
        problem: z.string().nullable(),
      })
      .nullable(),
  }),
});
export type ComputerStatus = z.infer<typeof computerStatus>;

export interface SecondFolderRequest {
  /** As the user has written it, for Windows or for Linux. Null for none. */
  folder: string | null;
}

/** What went wrong, in words for the user. */
export const computerProblem = z.object({ problem: z.string() });

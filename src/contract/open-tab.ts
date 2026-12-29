import { z } from 'zod';
import type { Space } from '@/domain';

/** Where a tab asks for a ticket. The connection itself is below it, at the address with the ticket (`server/open-tab`). */
export const OPEN_TAB_PATH = '/open-tab';

/** What an AI wants to show to the user: something with an id, or a page. */
export interface PageRequest {
  id?: string | undefined;
  view?: 'page' | 'side_panel' | 'graph' | undefined;
  path?: string | undefined;
  /** The workspace that a whole address leads to. A path alone is one of the workspace that is open. */
  space?: Space | undefined;
}

export type MessageToTab =
  /** The answer to every `here`. */
  | { type: 'welcome' }
  /** Whether the tab could do something now. It must not do anything yet. A tab from before an update has another commit than the server. */
  | { type: 'ask'; id: number; commit: string }
  /** Opens a page, if there is one to open, and describes the screen. */
  | { type: 'do'; id: number; open?: PageRequest };

export const messageFromTab = z.discriminatedUnion('type', [
  /** With the time at which the user has looked at the tab last. */
  z.object({ type: z.literal('here'), usedAt: z.number() }),
  z.object({ type: z.literal('ready'), id: z.int() }),
  z.object({ type: z.literal('unable'), id: z.int(), reason: z.string() }),
  z.object({
    type: z.literal('done'),
    id: z.int(),
    screen: z.record(z.string(), z.unknown()),
    text: z.string(),
  }),
  z.object({ type: z.literal('failed'), id: z.int(), reason: z.string() }),
]);
export type MessageFromTab = z.infer<typeof messageFromTab>;

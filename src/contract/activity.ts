import type { Id, IsoDateTime, NumberedName } from '@/domain';

/** Everything that an AI can have changed, as programs call it. */
export const ACTIVITY_TYPES = [
  'concept',
  'topic',
  'line',
  'kind of line',
  'field',
  'choice',
  'folder',
  'table view',
  'result',
  'document',
  'drawing',
  'file',
  'setting',
  'page of Render',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

interface Named {
  type: ActivityType;
  id: Id;
  /** The beginning of its title or name. What has none is called like what it belongs to, and a connection "A → B". */
  title: string;
  /** Whether it is there now. If not, this is how it was called last. */
  exists: boolean;
}

/** Something that an AI has changed. */
export interface ActivityThing extends Named {
  /** What has no page of its own is found here: a text at its concept, a table view at its folder. */
  of: Named | null;
}

export const JOB_STATES = ['done', 'undone', 'partly_undone'] as const;

/** What one AI or program has changed for one request of the user. */
export interface AiJob {
  id: Id;
  /** Who has done it, as in the history: "AI: Claude", "key: Copilot". */
  actor: string;
  /** What the user has asked for, as the AI has said it. Empty when a program has not said it. */
  title: string;
  startedAt: IsoDateTime;
  changedAt: IsoDateTime;
  /** When it was undone last, and who has done that: another AI, a key, or a browser of the user ("Chrome on Windows"). */
  undoneAt: IsoDateTime | null;
  undoneBy: string | null;
  /** The same when it was brought back since. */
  broughtBackAt: IsoDateTime | null;
  broughtBackBy: string | null;
  state: (typeof JOB_STATES)[number];
  /** After a year it is still listed, but cannot be undone any more. */
  canUndo: boolean;
  canBringBack: boolean;
  /** How many of each kind. What it has created and deleted again itself is not counted. */
  created: Partial<Record<ActivityType, number>>;
  changed: Partial<Record<ActivityType, number>>;
  deleted: Partial<Record<ActivityType, number>>;
  /** How many of them could not be taken back completely. */
  stayCount: number;
  /** The most important ones, at most five. */
  things: ActivityThing[];
}

export interface AiJobPage {
  items: AiJob[];
  total: number;
  /** The `offset` of the next page. */
  next: number | null;
}

/** Why something was not taken back. */
export const STAY_REASONS = ['changed', 'needed', 'deleted', 'missing'] as const;

export interface ActivityStay {
  /**
   * `changed`: somebody has changed it since. `needed`: something that stays needs it. `deleted`: it is gone, or what it
   * belongs to. `missing`: the earlier version is not there any more.
   */
  because: (typeof STAY_REASONS)[number];
  /** The fields that stay, if it is not all of it. */
  fields: string[];
  /** Of a text, the blocks that stay, and how the first of them begin. */
  blockIds: Id[];
  excerpts: string[];
  neededBy: ActivityThing | null;
  /**
   * The job that has done all of this, if that is certain; it can be undone first. `null` does not mean that it was the user:
   * then say only that something was changed since.
   */
  job: Pick<AiJob, 'id' | 'actor' | 'title'> | null;
}

export interface ActivityField {
  /** As in the record, for example `topicIds`. */
  name: string;
  /** Only the beginning of a text, and names instead of ids. Empty when there was nothing. */
  from: string;
  to: string;
  /** Of a list, `from` has what was taken out, and `to` what was added. Both are empty when only the order is different. */
  isList: boolean;
}

/** What a job has done to one thing. */
export interface ActivityChange extends ActivityThing {
  did: 'created' | 'changed' | 'deleted';
  /** What it has changed. Dates, and what is only counted, are left out. */
  fields: ActivityField[];
  /** Of a text or drawing: the numbers of its versions before and after. `from` is null when it was new. */
  versions: { from: number | null; to: number | null } | null;
  isUndone: boolean;
  stays: ActivityStay | null;
}

/** Everything that a job has done, a page at a time. What has stayed comes first. */
export interface AiJobChanges {
  job: AiJob;
  items: ActivityChange[];
  total: number;
  next: number | null;
}

/** What one request has undone or brought back. */
export interface UndoProgress {
  /** How many things are still to come. Ask again until it is 0: a large job takes several requests. */
  left: number;
  changed: number;
  /** What this request has left as it is, and why: the first of `stayCount`. */
  stays: (ActivityThing & { stays: ActivityStay })[];
  stayCount: number;
  /** Concepts whose name another one has by now, so they got a number behind it. */
  renamed: NumberedName[];
  job: AiJob;
}
